import type { Request, Response, NextFunction } from 'express';
import { verifyAuthToken, type VerifiedPrincipal } from '../lib/session.ts';

export interface AuthRequest extends Request {
  principal?: VerifiedPrincipal;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Akses ditolak: token autentikasi tidak ditemukan.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Akses ditolak: token autentikasi kosong.' });
    return;
  }

  const principal = await verifyAuthToken(token);
  if (!principal) {
    res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.' });
    return;
  }

  req.principal = principal;
  next();
}
