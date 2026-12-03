import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/billing/plans", () => ({
  billingEnforced: () => false,
  TRIAL_DAYS: 14,
}));

interface Received {
  mailFrom: string;
  rcptTo: string[];
  data: string;
}

/**
 * Minimal local SMTP server: enough of the protocol for nodemailer to log in
 * and deliver. `rejectRcpt` answers RCPT with a permanent failure.
 */
async function fakeSmtp(opts: { rejectRcpt?: boolean } = {}) {
  const received: Received[] = [];
  const server: Server = createServer((socket) => {
    let current: Received = { mailFrom: "", rcptTo: [], data: "" };
    let inData = false;
    let buffer = "";
    socket.write("220 fake ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let idx: number;
      while ((idx = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            received.push(current);
            current = { mailFrom: "", rcptTo: [], data: "" };
            socket.write("250 2.0.0 queued\r\n");
          } else {
            current.data += `${line}\n`;
          }
          continue;
        }
        const cmd = line.toUpperCase();
        if (cmd.startsWith("EHLO")) socket.write("250-fake\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (cmd.startsWith("AUTH")) socket.write("235 2.7.0 ok\r\n");
        else if (cmd.startsWith("MAIL FROM")) {
          current.mailFrom = line.slice(10);
          socket.write("250 ok\r\n");
        } else if (cmd.startsWith("RCPT TO")) {
          if (opts.rejectRcpt) socket.write("550 5.1.1 no such user\r\n");
          else {
            current.rcptTo.push(line.slice(8));
            socket.write("250 ok\r\n");
          }
        } else if (cmd === "DATA") {
          inData = true;
          socket.write("354 go\r\n");
        } else if (cmd === "QUIT") {
          socket.end("221 bye\r\n");
        } else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { server, port, received };
}

let server: Server | undefined;

afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

async function loadEmailWithSmtp(port: number) {
  vi.stubEnv("SMTP_HOST", "127.0.0.1");
  vi.stubEnv("SMTP_PORT", String(port));
  vi.stubEnv("SMTP_SECURE", "false");
  vi.stubEnv("SMTP_USER", "noreply@vetclicklab.test");
  vi.stubEnv("SMTP_PASSWORD", "fixture-password");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.resetModules();
  return import("../email");
}

describe("SMTP email delivery", () => {
  it("sends through the mailbox, keeping the display name and routing replies", async () => {
    const smtp = await fakeSmtp();
    server = smtp.server;
    const email = await loadEmailWithSmtp(smtp.port);

    expect(email.verificationEmailProvider()).toBe("smtp");
    const result = await email.sendEmail({
      to: "owner@example.com",
      subject: "Reminder",
      html: "<p>Hello</p>",
      from: "Happy Paws <frontdesk@happypaws.test>",
    });

    expect(result.success).toBe(true);
    expect(result.id).toBeTruthy();
    expect(smtp.received).toHaveLength(1);
    const [mail] = smtp.received;
    expect(mail!.mailFrom).toContain("noreply@vetclicklab.test");
    expect(mail!.rcptTo.join()).toContain("owner@example.com");
    expect(mail!.data).toMatch(/^From: "?Happy Paws"? <noreply@vetclicklab\.test>$/m);
    expect(mail!.data).toMatch(/^Reply-To: frontdesk@happypaws\.test$/m);
    expect(mail!.data).toMatch(/^Subject: Reminder$/m);
  });

  it("reports a rejected recipient as a definite failure", async () => {
    const smtp = await fakeSmtp({ rejectRcpt: true });
    server = smtp.server;
    const email = await loadEmailWithSmtp(smtp.port);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await email.sendVerificationEmailWithProviderEvidence({
      to: "nobody@example.com",
      name: "Test",
      verifyUrl: "https://app.vetclicklab.test/verify",
      attemptId: "attempt-1",
      idempotencyKey: "key-1",
    });

    expect(result).toMatchObject({
      success: false,
      provider: "smtp",
      outcome: "definite_failure",
      failureCode: "provider_rejected",
    });
    expect(smtp.received).toHaveLength(0);
  });

  it("refuses to send when SMTP is only partly configured", async () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_USER", "");
    vi.stubEnv("SMTP_PASSWORD", "");
    vi.resetModules();
    const email = await import("../email");

    await expect(
      email.sendEmail({ to: "a@example.com", subject: "x", html: "<p>x</p>" }),
    ).resolves.toMatchObject({ success: false });
  });
});
