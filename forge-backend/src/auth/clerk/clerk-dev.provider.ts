import { createClerkClient } from '@clerk/backend';
import { Injectable } from '@nestjs/common';

@Injectable()
export class ClerkDevProvider {
  session(secretKey: string, sessionId: string) {
    return createClerkClient({ secretKey }).sessions.getSession(sessionId);
  }

  user(secretKey: string, subject: string) {
    return createClerkClient({ secretKey }).users.getUser(subject);
  }

  revoke(secretKey: string, sessionId: string) {
    return createClerkClient({ secretKey }).sessions.revokeSession(sessionId);
  }
}
