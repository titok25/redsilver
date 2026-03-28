/**
 * /api/create-pix
 * Otimizado para performance e resposta rápida.
 */
module.exports = async function (req, res) {
  try {
    if (req.method === 'GET') return res.status(200).json({ ok: true });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = req.body || {};
    const amount = body.amount;

    const parseMoneyToCents = v => {
      if (v == null) return null;
      if (typeof v === 'number') return Number.isInteger(v) ? v : Math.round(v * 100);
      if (typeof v === 'string') {
        const cleaned = v.replace(/[^0-9,\.]/g, '').replace(',', '.');
        const parsed = Number(cleaned);
        if (!Number.isNaN(parsed)) return Math.round(parsed * 100);
      }
      return null;
    };

    let amountCents = parseMoneyToCents(amount);
    const publicKey = process.env.FREEPAY_PUBLIC_KEY;
    const secretKey = process.env.FREEPAY_SECRET_KEY;
    
    if (!publicKey || !secretKey) return res.status(500).json({ error: 'freepay_keys_missing' });

    const auth = Buffer.from(`${publicKey}:${secretKey}`).toString('base64');
    const fpPayload = { payment_method: 'pix' };

    if (process.env.FREEPAY_POSTBACK_URL) fpPayload.postback_url = process.env.FREEPAY_POSTBACK_URL;

    if (body.customer) {
      const customer = { ...body.customer };
      const doc = customer.document;
      if (doc && typeof doc === 'string') {
        const digits = doc.replace(/\D/g, '');
        const type = digits.length === 11 ? 'cpf' : 'cnpj';
        customer.document = { type, number: digits };
      }
      fpPayload.customer = customer;
    }

    if (Array.isArray(body.items) && body.items.length) {
      const items = body.items.map(it => ({
        name: it.name || 'item',
        quantity: parseInt(it.quantity) || 1,
        unit_price: parseMoneyToCents(it.unit_price) || 0
      }));
      fpPayload.items = items;
      fpPayload.amount = items.reduce((s, it) => s + (it.unit_price * it.quantity), 0);
    } else {
      fpPayload.amount = amountCents;
    }

    if (!fpPayload.amount || fpPayload.amount <= 0) return res.status(400).json({ error: 'invalid_amount' });

    // Chamada otimizada para a API da Freepay
    const resp = await fetch('https://api.freepaybrasil.com/v1/payment-transaction/create', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(fpPayload)
    });

    const json = await resp.json();

    // Normalização rápida para o frontend
    if (json && json.data) {
      const d = json.data;
      const pixObj = d.pix || d.payment || d.data || {};
      d.pixCode = d.pixCode || pixObj.qr_code || pixObj.qrcode || pixObj.code || pixObj.payload || null;
    }

    return res.status(resp.status || 200).json(json);
  } catch (err) {
    return res.status(500).json({ error: 'internal_error' });
  }
};
