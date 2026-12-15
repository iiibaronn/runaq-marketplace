import { waitUntil } from '@vercel/functions';
import { handleApi } from '../marketplace.mjs';

export default function handler(req,res) {
  return handleApi(req,res,waitUntil);
}
