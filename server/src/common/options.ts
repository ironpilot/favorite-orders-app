// Injection tokens for the pieces tests and deployments can replace.
export interface Mail {
  to: string;
  subject: string;
  text: string;
  [key: string]: unknown;
}

export interface Mailer {
  send(mail: Mail): unknown;
}

export const MAILER = Symbol('MAILER');
export const CLOCK = Symbol('CLOCK');
export const APP_URL = Symbol('APP_URL');

export type Clock = () => number;

// Default mailer logs messages; production deployments pass a real one to createApp.
export const consoleMailer: Mailer = {
  send: ({ to, subject, text }) => console.log(`[mail] to=${to} subject=${subject}\n${text}`),
};
