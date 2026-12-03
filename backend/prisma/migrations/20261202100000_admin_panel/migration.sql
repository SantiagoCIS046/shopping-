-- Fecha estimada de entrega del pedido (seguimiento para el cliente)
ALTER TABLE "Order" ADD COLUMN "estimatedDeliveryAt" TIMESTAMP(3);
