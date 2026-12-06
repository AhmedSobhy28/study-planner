import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Every protected route uses this: a valid Bearer token or 401. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
