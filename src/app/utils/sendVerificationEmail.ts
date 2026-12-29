import config from "../../config";
import emailSender from "./emailSender";
import { jwtHelpers } from "./jwtHelpers";

export const EMAIL_VERIFICATION_PURPOSE = "EMAIL_VERIFICATION";

export const sendVerificationEmail = async (user: {
  id: string;
  email: string;
}) => {
  const verifyToken = jwtHelpers.generateToken(
    {
      id: user.id,
      email: user.email,
      purpose: EMAIL_VERIFICATION_PURPOSE,
    },
    config.jwt.verify_email_secret as string,
    config.jwt.verify_email_expires_in
  );

  const verifyLink = `${config.site_url.client_url}/verify-email?token=${verifyToken}`;

  await emailSender(
    user.email,
    `
      <div>
        <p>Welcome to Bazarly!</p>
        <p>Please verify your email address by clicking the link below:</p>
        <p>
          <a href="${verifyLink}">
            <button>Verify Email</button>
          </a>
        </p>
        <p><strong>Note:</strong> This link expires after ${config.jwt.verify_email_expires_in}.</p>
      </div>
    `,
    "Verify Your Email Address"
  );
};
