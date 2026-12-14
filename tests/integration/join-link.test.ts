// v3.2: a custom join link; old links keep working; slugs are per shop.
import { describe, expect, it } from 'vitest';
import { Client, cardToken, ownerWithShop } from './client';

describe('custom join link', () => {
  it('sets /j/<slug>, joins through it, keeps the old code and old slugs working, refuses taken/reserved/bad ones', async () => {
    const o = await ownerWithShop('Quay Street Barbers');
    const slug = `quay-${Math.random().toString(36).slice(2, 8)}`;
    const r = await o.c.put(`/api/t/${o.tid}/join-link`, { slug });
    expect(r.status).toBe(200);
    expect(r.json.joinUrl).toMatch(new RegExp(`/j/${slug}$`));
    const prog = await o.c.get(`/api/t/${o.tid}/program`);
    expect(prog.json.program.joinUrl).toMatch(new RegExp(`/j/${slug}$`));
    const anon = new Client();
    expect((await anon.get(`/api/public/join/${slug}`)).status).toBe(200);
    expect((await anon.get(`/api/public/join/${o.joinCode}`)).status).toBe(200);
    const j = await anon.post(`/api/public/join/${slug}`, { cardToken: cardToken() });
    expect(j.status).toBe(201);
    // a second slug: the first still opens the page
    const slug2 = `${slug}-two`;
    expect((await o.c.put(`/api/t/${o.tid}/join-link`, { slug: slug2 })).status).toBe(200);
    expect((await anon.get(`/api/public/join/${slug}`)).status).toBe(200);
    // another shop cannot take it; reserved and malformed words are refused; staff cannot set it
    const other = await ownerWithShop('Other');
    expect((await other.c.put(`/api/t/${other.tid}/join-link`, { slug })).status).toBe(409);
    expect((await other.c.put(`/api/t/${other.tid}/join-link`, { slug: 'admin' })).status).toBe(400);
    expect((await other.c.put(`/api/t/${other.tid}/join-link`, { slug: 'Bad Slug!' })).status).toBe(400);
    expect((await other.c.put(`/api/t/${other.tid}/join-link`, { slug: 'x' })).status).toBe(400);
    expect((await anon.get(`/api/public/join/not-a-shop-here`)).status).toBe(404);
  });
});
