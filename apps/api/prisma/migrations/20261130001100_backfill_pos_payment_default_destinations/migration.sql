DO $$
DECLARE
  v_tenant_id uuid;
  v_banesco_id uuid;
  v_mercantil_id uuid;
  v_paypal_id uuid;
BEGIN
  FOR v_tenant_id IN
    SELECT DISTINCT tenant_id
    FROM payment_methods
    WHERE name IN ('Punto de Venta / Débito', 'Punto de Venta / Credito', 'Pago Móvil Mercantil', 'PayPal')
  LOOP
    SELECT id INTO v_banesco_id
    FROM bank_accounts
    WHERE tenant_id = v_tenant_id
      AND account_number = '0134-0123-45-0001234567';

    SELECT id INTO v_mercantil_id
    FROM bank_accounts
    WHERE tenant_id = v_tenant_id
      AND account_number = '0105-0987-65-0007654321';

    SELECT id INTO v_paypal_id
    FROM wallets
    WHERE tenant_id = v_tenant_id
      AND name = 'Paypal - Luis A Valencia';

    IF v_paypal_id IS NULL THEN
      INSERT INTO wallets (id, tenant_id, name, provider, currency, is_active)
      VALUES (gen_random_uuid(), v_tenant_id, 'Paypal - Luis A Valencia', 'PAYPAL', 'USD', true)
      RETURNING id INTO v_paypal_id;
    END IF;

    UPDATE payment_methods
    SET destination_type = 'BANK_ACCOUNT',
        default_account_id = v_banesco_id
    WHERE tenant_id = v_tenant_id
      AND name IN ('Punto de Venta / Débito', 'Punto de Venta / Credito')
      AND v_banesco_id IS NOT NULL
      AND default_account_id IS NULL;

    UPDATE payment_methods
    SET destination_type = 'BANK_ACCOUNT',
        default_account_id = v_mercantil_id
    WHERE tenant_id = v_tenant_id
      AND name = 'Pago Móvil Mercantil'
      AND v_mercantil_id IS NOT NULL
      AND default_account_id IS NULL;

    UPDATE payment_methods
    SET destination_type = 'WALLET',
        default_wallet_id = v_paypal_id
    WHERE tenant_id = v_tenant_id
      AND name = 'PayPal'
      AND v_paypal_id IS NOT NULL
      AND default_wallet_id IS NULL;
  END LOOP;
END $$;
