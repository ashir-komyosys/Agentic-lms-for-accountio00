import nodemailer from "nodemailer";
import { getServerEnv } from "@/lib/env";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export async function sendTransactionalEmail(
  input: SendEmailInput
): Promise<{ sent: true } | { sent: false; reason: string }> {
  const env = getServerEnv();
  const provider = env.EMAIL_PROVIDER.trim().toLowerCase();
  const apiKey = env.EMAIL_API_KEY.trim();
  const fromAddress = env.EMAIL_FROM_ADDRESS.trim();
  const fromName = env.EMAIL_FROM_NAME.trim() || "Accountio AI Academy";

  if (!provider || !apiKey || !fromAddress) {
    return { sent: false, reason: "EMAIL_NOT_CONFIGURED" };
  }

  const fromHeader = `${fromName} <${fromAddress}>`;

  try {
    if (provider === "resend") {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [input.to],
          subject: input.subject,
          text: input.text,
          html: input.html,
        }),
      });
      if (!response.ok) {
        return { sent: false, reason: `RESEND_${response.status}` };
      }
      return { sent: true };
    }

    if (provider === "smtp" || provider === "gmail") {
      const host = process.env.EMAIL_SMTP_HOST?.trim() || "smtp.gmail.com";
      const port = Number(process.env.EMAIL_SMTP_PORT || "587");
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: {
          user: process.env.EMAIL_SMTP_USER?.trim() || fromAddress,
          pass: apiKey,
        },
      });
      await transporter.sendMail({
        from: fromHeader,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
      return { sent: true };
    }

    return { sent: false, reason: "UNSUPPORTED_EMAIL_PROVIDER" };
  } catch (error) {
    return {
      sent: false,
      reason: error instanceof Error ? error.message.slice(0, 120) : "EMAIL_SEND_FAILED",
    };
  }
}

export function buildApprovalEmailContent(params: {
  fullName: string;
  roleLabel: "Student" | "Teacher";
  loginUrl: string;
}) {
  const safeName = params.fullName.trim() || "Applicant";
  const subject = "Your Accountio AI Academy Application Has Been Approved";
  const text = [
    `Hello ${safeName},`,
    "",
    `Your ${params.roleLabel} application on Accountio AI Academy has been approved.`,
    "You can now sign in to your workspace using the link below:",
    params.loginUrl,
    "",
    "Best regards,",
    "Accountio AI Academy",
  ].join("\n");

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #191817; line-height: 1.6;">
      <h2 style="color: #EA5003; margin-bottom: 8px;">Application Approved</h2>
      <p>Hello <strong>${safeName.replace(/[<>&"]/g, "")}</strong>,</p>
      <p>Your <strong>${params.roleLabel}</strong> application on <strong>Accountio AI Academy</strong> has been approved.</p>
      <p style="margin: 24px 0;">
        <a href="${params.loginUrl}" style="display: inline-block; background-color: #EA5003; color: #FFFFFF; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 10px;">
          Sign in to Accountio LMS
        </a>
      </p>
      <p style="font-size: 13px; color: #53565D;">
        Or copy and paste this link into your browser:<br />
        <a href="${params.loginUrl}" style="color: #B93D00;">${params.loginUrl}</a>
      </p>
      <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 24px 0;" />
      <p style="font-size: 12px; color: #686B73;">Accountio AI Academy · accountio.ai</p>
    </div>
  `.trim();

  return { subject, text, html };
}
