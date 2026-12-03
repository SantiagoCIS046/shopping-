-- Pago contra entrega: recargo aplicado al pedido
ALTER TABLE "Order" ADD COLUMN "surchargeAmount" INTEGER NOT NULL DEFAULT 0;

-- Factura a nombre de empresa: razón social y NIT
ALTER TABLE "Order" ADD COLUMN "companyName" TEXT;
ALTER TABLE "Order" ADD COLUMN "companyNit" TEXT;
