import env from '#start/env'
import { defineConfig, transports } from '@adonisjs/mail'

/**
 * Emails are never sent from an HTTP request: a queue job of
 * @adonisjs/queue sends them (queue "mails", see app/jobs). In
 * development the SMTP server is MailDev (npx maildev), which captures
 * every email on localhost:1025 and shows them on http://localhost:1080.
 */
const mailConfig = defineConfig({
  default: env.get('MAIL_MAILER'),

  /**
   * The default sender's email address and name. It is used when
   * no sender is explicitly defined for an email.
   */
  from: {
    address: env.get('MAIL_FROM_ADDRESS'),
    name: env.get('MAIL_FROM_NAME'),
  },

  /**
   * Shared with all the email templates.
   */
  globals: {
    brandName: 'Ciné-club',
  },

  mailers: {
    smtp: transports.smtp({
      host: env.get('SMTP_HOST'),
      port: env.get('SMTP_PORT'),

      /**
       * Fail fast when the SMTP server is down or hangs, so the job fails
       * and the queue retries it later, instead of holding a worker slot
       * for minutes (nodemailer defaults: 2 min to connect, 10 min idle).
       */
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,

      /**
       * Uncomment the auth block if your SMTP
       * server needs authentication
       */
      /* auth: {
        type: 'login',
        user: env.get('SMTP_USERNAME'),
        pass: env.get('SMTP_PASSWORD'),
      }, */
    }),
  },
})

export default mailConfig

declare module '@adonisjs/mail/types' {
  export interface MailersList extends InferMailers<typeof mailConfig> {}
}
