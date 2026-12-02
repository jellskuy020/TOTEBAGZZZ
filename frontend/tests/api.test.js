const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/handler.js');

const originalFetch = global.fetch;
process.env.SUPABASE_URL = 'https://project.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

function responseCapture() {
    return {
        statusCode: 200,
        payload: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.payload = payload;
            return this;
        },
        end() {
            return this;
        }
    };
}

async function invoke(method, url, { body, authorization } = {}) {
    const req = {
        method,
        url,
        body,
        headers: { host: 'example.vercel.app', ...(authorization ? { authorization } : {}) }
    };
    const res = responseCapture();
    await handler(req, res);
    return res;
}

test.after(() => {
    global.fetch = originalFetch;
});

test('public product listing uses the server-only Supabase key', async () => {
    let request;
    global.fetch = async (url, options) => {
        request = { url: String(url), options };
        return new Response(JSON.stringify([{ id: 1, name: 'Canvas Tote', price: 69000, stock: 4, active: true }]), { status: 200 });
    };

    const res = await invoke('GET', '/api/products');

    assert.equal(res.statusCode, 200);
    assert.equal(res.payload[0].imageUrl, undefined);
    assert.equal(request.options.headers.apikey, 'test-service-role-key');
    assert.match(request.url, /active=eq\.true/);
});

test('password login uses the publishable key without treating it as a bearer token', async () => {
    const calls = [];
    global.fetch = async (url, options) => {
        calls.push({ url: String(url), options });
        if (String(url).includes('/auth/v1/token?grant_type=password')) {
            return new Response(JSON.stringify({
                access_token: 'user-token',
                refresh_token: 'refresh-token',
                user: { id: 'auth-user-id' }
            }), { status: 200 });
        }
        return new Response(JSON.stringify([{
            id: 'auth-user-id',
            name: 'Customer',
            email: 'customer@example.com',
            role: 'CUSTOMER',
            points: 0
        }]), { status: 200 });
    };

    const res = await invoke('POST', '/api/auth/login', {
        body: { email: 'customer@example.com', password: 'long-password' }
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.accessToken, 'user-token');
    assert.equal(calls[0].options.headers.apikey, 'test-anon-key');
    assert.equal(calls[0].options.headers.Authorization, undefined);
});

test('static Vercel endpoint dispatches nested auth routes from the path query', async () => {
    let called = false;
    global.fetch = async () => {
        called = true;
        return new Response('{}', { status: 200 });
    };

    const res = await invoke('POST', '/api/handler?path=auth%2Fregister', { body: {} });

    assert.equal(res.statusCode, 400);
    assert.match(res.payload.error, /Nama, email, dan password/);
    assert.equal(called, false);
});

test('protected endpoints reject requests without a Supabase session', async () => {
    let called = false;
    global.fetch = async () => {
        called = true;
        return new Response('{}', { status: 200 });
    };

    const res = await invoke('GET', '/api/admin/orders');

    assert.equal(res.statusCode, 401);
    assert.equal(called, false);
});

test('customer sessions cannot access admin endpoints', async () => {
    const calls = [];
    global.fetch = async url => {
        const requestUrl = String(url);
        calls.push(requestUrl);
        if (requestUrl.endsWith('/auth/v1/user')) {
            return new Response(JSON.stringify({ id: 'customer-id' }), { status: 200 });
        }
        return new Response(JSON.stringify([{
            id: 'customer-id',
            name: 'Customer',
            email: 'customer@example.com',
            role: 'CUSTOMER',
            points: 0
        }]), { status: 200 });
    };

    const res = await invoke('GET', '/api/admin/orders', { authorization: 'Bearer customer-token' });

    assert.equal(res.statusCode, 403);
    assert.equal(calls.some(url => url.includes('/rest/v1/orders')), false);
});

test('admin product image upload stores a validated image in public storage', async () => {
    const calls = [];
    global.fetch = async (url, options) => {
        const requestUrl = String(url);
        calls.push({ url: requestUrl, options });
        if (requestUrl.endsWith('/auth/v1/user')) {
            return new Response(JSON.stringify({ id: 'admin-id' }), { status: 200 });
        }
        if (requestUrl.includes('/rest/v1/user_profiles?')) {
            return new Response(JSON.stringify([{
                id: 'admin-id',
                name: 'Admin',
                email: 'admin@example.com',
                role: 'ADMIN',
                points: 0
            }]), { status: 200 });
        }
        if (requestUrl.includes('/storage/v1/object/product-images/')) {
            return new Response(JSON.stringify({ Key: 'product-images/test.png' }), { status: 200 });
        }
        throw new Error(`Unexpected request: ${requestUrl}`);
    };

    const res = await invoke('POST', '/api/admin/product-images', {
        authorization: 'Bearer admin-token',
        body: { image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lJ8AAAAASUVORK5CYII=' }
    });

    assert.equal(res.statusCode, 201);
    assert.match(res.payload.imageUrl, /^https:\/\/project\.supabase\.co\/storage\/v1\/object\/public\/product-images\//);
    const upload = calls.find(call => call.url.includes('/storage/v1/object/product-images/'));
    assert.equal(upload.options.headers.apikey, 'test-service-role-key');
    assert.equal(upload.options.headers['Content-Type'], 'image/png');
    assert.ok(upload.options.body instanceof Uint8Array);
});

test('product image upload rejects unauthenticated callers', async () => {
    let called = false;
    global.fetch = async () => {
        called = true;
        return new Response('{}', { status: 200 });
    };
    const res = await invoke('POST', '/api/admin/product-images', {
        body: { image: 'data:image/png;base64,AAAA' }
    });
    assert.equal(res.statusCode, 401);
    assert.equal(called, false);
});

test('checkout uses the authenticated customer profile rather than a client-supplied id', async () => {
    const calls = [];
    global.fetch = async (url, options) => {
        const requestUrl = String(url);
        calls.push({ url: requestUrl, options });
        if (requestUrl.endsWith('/auth/v1/user')) {
            return new Response(JSON.stringify({ id: 'auth-user-id' }), { status: 200 });
        }
        if (requestUrl.includes('/rest/v1/user_profiles?')) {
            return new Response(JSON.stringify([{
                id: 'auth-user-id',
                name: 'Customer',
                email: 'customer@example.com',
                role: 'CUSTOMER',
                points: 0
            }]), { status: 200 });
        }
        return new Response(JSON.stringify({
            orderId: 12,
            subtotal: 89000,
            discount: 0,
            total: 89000,
            pointsEarned: 80,
            pointsBalance: 0,
            status: 'PENDING_PAYMENT',
            qrisImageUrl: '/assets/qris.jpg'
        }), { status: 200 });
    };

    const res = await invoke('POST', '/api/checkout', {
        authorization: 'Bearer user-access-token',
        body: {
            customerId: 'attacker-chosen-id',
            items: [{ customName: 'Custom Tote', quantity: 1 }],
            pointsToUse: 0,
            shippingAddress: 'Test address',
            shippingMethod: 'JNE',
            shippingCost: 15000
        }
    });

    assert.equal(res.statusCode, 200);
    const rpcRequest = calls.find(call => call.url.includes('/rpc/place_order'));
    assert.equal(JSON.parse(rpcRequest.options.body).p_customer_id, 'auth-user-id');
    assert.equal(rpcRequest.options.headers.apikey, 'test-service-role-key');
    assert.equal(res.payload.qrisPayload.slice(-4).length, 4);
    assert.match(res.payload.qrisImageUrl, /^data:image\/png;base64,/);
});

test('public product reviews use server-side profile data', async () => {
    global.fetch = async url => {
        const requestUrl = String(url);
        if (requestUrl.includes('/rest/v1/product_reviews')) {
            return new Response(JSON.stringify([{
                id: 9,
                rating: 5,
                review_text: 'Bagus sekali',
                created_at: '2026-12-02T10:00:00Z',
                customer_id: 'customer-id'
            }]), { status: 200 });
        }
        return new Response(JSON.stringify([{ id: 'customer-id', name: 'Sinta' }]), { status: 200 });
    };

    const res = await invoke('GET', '/api/products/1/reviews');

    assert.equal(res.statusCode, 200);
    assert.equal(res.payload[0].customerName, 'Sinta');
    assert.equal(res.payload[0].rating, 5);
});

test('shipping status requires and forwards a tracking number', async () => {
    const calls = [];
    global.fetch = async (url, options) => {
        const requestUrl = String(url);
        calls.push({ url: requestUrl, options });
        if (requestUrl.endsWith('/auth/v1/user')) {
            return new Response(JSON.stringify({ id: 'admin-id' }), { status: 200 });
        }
        if (requestUrl.includes('/rest/v1/user_profiles?')) {
            return new Response(JSON.stringify([{
                id: 'admin-id',
                name: 'Admin',
                email: 'admin@example.com',
                role: 'ADMIN',
                points: 0
            }]), { status: 200 });
        }
        return new Response(JSON.stringify({ id: 12, status: 'SHIPPED', trackingNumber: 'JNE123456789' }), { status: 200 });
    };

    const missing = await invoke('PATCH', '/api/admin/orders/12/status', {
        authorization: 'Bearer admin-token',
        body: { status: 'SHIPPED', trackingNumber: '' }
    });
    assert.equal(missing.statusCode, 400);

    const res = await invoke('PATCH', '/api/admin/orders/12/status', {
        authorization: 'Bearer admin-token',
        body: { status: 'SHIPPED', trackingNumber: ' JNE123456789 ' }
    });
    assert.equal(res.statusCode, 200);
    const rpcRequest = calls.find(call => call.url.includes('/rpc/set_order_status'));
    assert.equal(JSON.parse(rpcRequest.options.body).p_tracking_number, 'JNE123456789');
});

test('chat endpoints require authentication', async () => {
    let called = false;
    global.fetch = async () => {
        called = true;
        return new Response('{}', { status: 200 });
    };

    const res = await invoke('GET', '/api/orders/12/messages');

    assert.equal(res.statusCode, 401);
    assert.equal(called, false);
});
