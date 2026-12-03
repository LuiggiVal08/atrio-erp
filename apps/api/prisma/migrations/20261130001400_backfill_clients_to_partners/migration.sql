INSERT INTO partners (
  id, tenant_id, type, legal_name, tax_id_value, tax_id_country, tax_id_type,
  status, metadata_source, external_id, created_by_id, updated_by_id,
  created_at, updated_at, deleted_at
)
SELECT
  c.id,
  c.tenant_id,
  CASE
    WHEN c.identification_type::text LIKE 'RIF%' OR c.identification_type::text LIKE 'NIT%'
      OR c.tax_id ILIKE 'J%' OR c.tax_id ILIKE 'G%' THEN 'COMPANY'
    ELSE 'PERSON'
  END::"PartnerType",
  c.legal_name,
  c.document_id,
  CASE WHEN c.identification_type::text LIKE '%_CO' THEN 'CO' ELSE 'VE' END,
  COALESCE(
    CASE c.identification_type::text
      WHEN 'RIF_VE' THEN 'RIF'
      WHEN 'CI_VE' THEN 'CI'
      WHEN 'PASS_VE' THEN 'PASS'
      WHEN 'CC_CO' THEN 'CC'
      WHEN 'CE_CO' THEN 'CE'
      WHEN 'NIT_CO' THEN 'NIT'
      WHEN 'TI_CO' THEN 'TI'
      WHEN 'PASS_CO' THEN 'PASS'
    END,
    'DOC'
  ),
  CASE
    WHEN c.deleted_at IS NOT NULL THEN 'ARCHIVED'
    WHEN c.is_active THEN 'ACTIVE'
    ELSE 'INACTIVE'
  END::"PartnerStatus",
  'client',
  c.document_id,
  (SELECT u.id FROM users u WHERE u.tenant_id = c.tenant_id ORDER BY u.created_at LIMIT 1),
  (SELECT u.id FROM users u WHERE u.tenant_id = c.tenant_id ORDER BY u.created_at LIMIT 1),
  c.created_at,
  c.updated_at,
  c.deleted_at
FROM clients c
WHERE EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = c.tenant_id)
ON CONFLICT (id) DO NOTHING;

INSERT INTO partner_roles (partner_id, role)
SELECT c.id, 'CUSTOMER'::"PartnerRoleType"
FROM clients c
WHERE EXISTS (SELECT 1 FROM partners p WHERE p.id = c.id)
ON CONFLICT (partner_id, role) DO NOTHING;

INSERT INTO partner_events (id, partner_id, event_type, payload, occurred_at, created_by_id)
SELECT
  gen_random_uuid(),
  c.id,
  'compatibility.client.identity',
  jsonb_build_object(
    'firstName', c.first_name,
    'middleName', c.middle_name,
    'lastName', c.last_name,
    'secondLastName', c.second_last_name,
    'contributorType', c.contributor_type
  ),
  c.created_at,
  (SELECT u.id FROM users u WHERE u.tenant_id = c.tenant_id ORDER BY u.created_at LIMIT 1)
FROM clients c
WHERE EXISTS (SELECT 1 FROM partners p WHERE p.id = c.id)
  AND NOT EXISTS (
    SELECT 1 FROM partner_events e
    WHERE e.partner_id = c.id AND e.event_type = 'compatibility.client.identity'
  )
  AND EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = c.tenant_id);

INSERT INTO contacts (
  id, partner_id, full_name, email, phone, is_primary,
  created_by_id, updated_by_id, created_at, updated_at
)
SELECT
  gen_random_uuid(),
  c.id,
  COALESCE(NULLIF(concat_ws(' ', c.first_name, c.middle_name, c.last_name, c.second_last_name), ''), c.legal_name),
  c.email,
  c.phone,
  TRUE,
  (SELECT u.id FROM users u WHERE u.tenant_id = c.tenant_id ORDER BY u.created_at LIMIT 1),
  (SELECT u.id FROM users u WHERE u.tenant_id = c.tenant_id ORDER BY u.created_at LIMIT 1),
  c.created_at,
  c.updated_at
FROM clients c
WHERE EXISTS (SELECT 1 FROM partners p WHERE p.id = c.id)
  AND (c.email IS NOT NULL OR c.phone IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM contacts ct WHERE ct.partner_id = c.id)
  AND EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = c.tenant_id);

INSERT INTO partner_addresses (
  id, partner_id, type, line1, line2, city, state, country, is_primary,
  created_by_id, updated_by_id, created_at, updated_at, deleted_at
)
SELECT
  gen_random_uuid(),
  c.id,
  'FISCAL'::"AddressType",
  a.address_line,
  a.reference,
  a.city,
  a.state,
  a.country,
  TRUE,
  (SELECT u.id FROM users u WHERE u.tenant_id = c.tenant_id ORDER BY u.created_at LIMIT 1),
  (SELECT u.id FROM users u WHERE u.tenant_id = c.tenant_id ORDER BY u.created_at LIMIT 1),
  c.created_at,
  c.updated_at,
  a.deleted_at
FROM clients c
JOIN addresses a ON a.id = c.address_id
WHERE EXISTS (SELECT 1 FROM partners p WHERE p.id = c.id)
  AND NOT EXISTS (
    SELECT 1 FROM partner_addresses pa WHERE pa.partner_id = c.id AND pa.type = 'FISCAL'
  )
  AND EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = c.tenant_id);
