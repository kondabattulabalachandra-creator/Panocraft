declare global {
  namespace Express {
    interface Request {
      user?: import('./users.js').PublicUser;
      sessionTokenHash?: string;
    }
  }
}

export {};
