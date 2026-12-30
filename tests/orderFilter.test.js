const { app, request, getAdminToken, registerUser } = require('./setup');
const db = require('../src/database');

const recipient = {
  recipientName: '篩選測試收件人',
  recipientEmail: 'filter@example.com',
  recipientAddress: '台北市測試路 8 號',
  shippingMethod: 'home_delivery',
  isRemoteArea: false,
  isExpress: false,
};

async function createProduct() {
  const adminToken = await getAdminToken();
  const res = await request(app)
    .post('/api/admin/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: `篩選測試花 ${Date.now()}-${Math.random()}`, description: 'test', price: 100, stock: 100, image_url: 'https://example.com/a.jpg' });
  return res.body.data.id;
}

async function createOrders(token, count) {
  const productId = await createProduct();
  const ids = [];
  for (let i = 0; i < count; i++) {
    await request(app).post('/api/cart').set('Authorization', `Bearer ${token}`).send({ productId, quantity: 1 });
    const res = await request(app).post('/api/orders').set('Authorization', `Bearer ${token}`).send(recipient);
    expect(res.status).toBe(201);
    ids.push(res.body.data.id);
  }
  return ids;
}

function listOrders(token, query = '') {
  return request(app).get(`/api/orders${query}`).set('Authorization', `Bearer ${token}`);
}

describe('GET /api/orders filter and pagination', () => {
  let token;
  let ids;

  beforeAll(async () => {
    ({ token } = await registerUser());
    ids = await createOrders(token, 12);
    await request(app)
      .patch(`/api/orders/${ids[3]}/pay`)
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'success' });
  });

  it('defaults to page 1, limit 10, newest first', async () => {
    const res = await listOrders(token);

    expect(res.status).toBe(200);
    expect(res.body.error).toBeNull();
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 10, total: 12, totalPages: 2 });
    // Orders created within the same second fall back to insertion order, newest first
    expect(res.body.data.orders.map((o) => o.id)).toEqual([...ids].reverse().slice(0, 10));
  });

  it('returns the last partial page', async () => {
    const res = await listOrders(token, '?page=3&limit=5');

    expect(res.status).toBe(200);
    expect(res.body.data.orders.map((o) => o.id)).toEqual([ids[1], ids[0]]);
    expect(res.body.data.pagination).toEqual({ page: 3, limit: 5, total: 12, totalPages: 3 });
  });

  it('returns an empty page past the end', async () => {
    const res = await listOrders(token, '?page=9&limit=5');

    expect(res.status).toBe(200);
    expect(res.body.data.orders).toEqual([]);
    expect(res.body.data.pagination).toEqual({ page: 9, limit: 5, total: 12, totalPages: 3 });
  });

  it('filters by status', async () => {
    const paid = await listOrders(token, '?status=paid');
    expect(paid.body.data.orders.map((o) => o.id)).toEqual([ids[3]]);
    expect(paid.body.data.pagination.total).toBe(1);

    const pending = await listOrders(token, '?status=pending&limit=50');
    expect(pending.body.data.pagination.total).toBe(11);
    expect(pending.body.data.orders.every((o) => o.status === 'pending')).toBe(true);

    const failed = await listOrders(token, '?status=failed');
    expect(failed.body.data).toEqual({ orders: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
  });

  it.each(['100', '51'])('caps limit=%s at 50', async (limit) => {
    const res = await listOrders(token, `?limit=${limit}`);

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.limit).toBe(50);
    expect(res.body.data.orders).toHaveLength(12);
  });

  it.each([
    '?status=unknown',
    '?status=',
    '?status=PAID',
    '?page=0',
    '?page=-1',
    '?page=1.5',
    '?page=abc',
    '?page=',
    '?limit=0',
    '?limit=-1',
    '?limit=2.5',
    '?limit=ten',
    '?page=1&page=2',
    '?page=99999999999999999999',
    '?status=paid&status=pending',
  ])('rejects %s with 400', async (query) => {
    const res = await listOrders(token, query);

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ data: null, error: 'VALIDATION_ERROR' });
  });

  it("never returns another member's orders", async () => {
    const { token: otherToken } = await registerUser();
    const otherIds = await createOrders(otherToken, 2);

    const res = await listOrders(otherToken, '?limit=50');
    expect(res.body.data.pagination.total).toBe(2);
    expect(res.body.data.orders.map((o) => o.id).sort()).toEqual([...otherIds].sort());

    const mine = await listOrders(token, '?limit=50');
    expect(mine.body.data.pagination.total).toBe(12);
    expect(mine.body.data.orders.some((o) => otherIds.includes(o.id))).toBe(false);
  });

  it('sorts by created_at before insertion order', async () => {
    const { token: sortToken } = await registerUser();
    const [first, second, third] = await createOrders(sortToken, 3);
    // Make the most recently inserted order the oldest one
    db.prepare("UPDATE orders SET created_at = datetime('now', '-1 day') WHERE id = ?").run(third);
    db.prepare("UPDATE orders SET created_at = datetime('now', '+1 day') WHERE id = ?").run(first);

    const res = await listOrders(sortToken);
    expect(res.body.data.orders.map((o) => o.id)).toEqual([first, second, third]);
  });

  it.each([
    '?page=9007199254740000&limit=1',
    '?page=900000000000000&limit=1',
    '?page=180143985094819&limit=50',
  ])('returns an empty page for a very large but safe %s', async (query) => {
    const res = await listOrders(token, query);

    expect(res.status).toBe(200);
    expect(res.body.data.orders).toEqual([]);
    expect(res.body.data.pagination.total).toBe(12);
  });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/orders');
    expect(res.status).toBe(401);
  });
});
