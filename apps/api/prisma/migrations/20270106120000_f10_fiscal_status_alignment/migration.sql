-- Migration: 20270106120000_f10_fiscal_status_alignment
-- Add new FiscalDocumentStatus values: REJECTED, VOIDED, NOT_REQUIRED
-- Idempotent: ADD VALUE IF NOT EXISTS

-- Add REJECTED value if not exists
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'REJECTED' AND enumtypid = 'FiscalDocumentStatus'::regtype) THEN
        ALTER TYPE "FiscalDocumentStatus" ADD VALUE 'REJECTED';
    END IF;
END
$$;

-- Add VOIDED value if not exists
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'VOIDED' AND enumtypid = 'FiscalDocumentStatus'::regtype) THEN
        ALTER TYPE "FiscalDocumentStatus" ADD VALUE 'VOIDED';
    END IF;
END
$$;

-- Add NOT_REQUIRED value if not exists
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'NOT_REQUIRED' AND enumtypid = 'FiscalDocumentStatus'::regtype) THEN
        ALTER TYPE "FiscalDocumentStatus" ADD VALUE 'NOT_REQUIRED';
    END IF;
END
$$;