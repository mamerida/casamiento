import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL');

export const sql = postgres(url, { max: 5 });
