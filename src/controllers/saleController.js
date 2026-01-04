import { generateSalesReportPDF } from "../utils/reportGenerator.js";
import dayjs from "dayjs";
import prisma from "../prismaClient.js";

const DEFAULT_CLIENT_ID = 1;

export const createSale = async (req, res) => {
  const {
    clientId,
    subtotal,
    discount,
    surcharge,
    total,
    paymentType,
    items,
    paymentDetails,
  } = req.body;

  const userId = req.user.id;

  if (!items || items.length === 0) {
    return res
      .status(400)
      .json({ message: "Debe incluir al menos un producto en la venta" });
  }

  try {
    const lastSale = await prisma.sale.findFirst({
      orderBy: { id: "desc" },
    });
    const number = String((lastSale?.id || 0) + 1).padStart(6, "0");

    // 🧾 Crear venta
    const sale = await prisma.sale.create({
      data: {
        number,
        client: {connect: {id: clientId ?? DEFAULT_CLIENT_ID}},
        user: {connect: {id:userId}},
        subtotal,
        discount,
        surcharge,
        total,
        paymentType,
        isExchange: items.some((i) => i.isReturn),

        items: {
          create: items.map((item) => ({
            productId: item.productId,
            code: item.code,
            description: item.description,
            price: item.price,
            qty: item.qty,
            subtotal: item.subtotal,
            isReturn: item.isReturn || false,
          })),
        },

        payments: {
          create:
            paymentDetails?.map((p) => ({
              type: p.type,
              amount: p.amount,
            })) || [],
        },
      },
      include: {
        client: true,
        user: true,
        items: true,
        payments: true,
      },
    });

    // 📦 Actualizar stock
    for (const item of items) {
      const product = await prisma.product.findUnique({
        where: { id: item.productId },
      });

      if (!product) {
        return res.status(400).json({
          message: `Producto no encontrado`,
        });
      }

      // 🔁 Devolución
      if (item.isReturn) {
        await prisma.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.qty } },
        });

        await prisma.stockMovement.create({
          data: {
            productId: item.productId,
            type: "RETURN",
            qty: item.qty,
            reason: `Devolución en venta #${number}`,
            userId,
          },
        });
      } else {
        // 🛑 Venta normal
        if (product.stock < item.qty) {
          return res.status(400).json({
            message: `Stock insuficiente para ${item.description}`,
          });
        }

        await prisma.product.update({
          where: { id: item.productId },
          data: { stock: { decrement: item.qty } },
        });

        await prisma.stockMovement.create({
          data: {
            productId: item.productId,
            type: "OUT",
            qty: item.qty,
            reason: `Venta #${number}`,
            userId,
          },
        });
      }
    }

    // 💳 Cuenta corriente
    if (paymentType === "CCA" && clientId) {
      await prisma.client.update({
        where: { id: clientId },
        data: {
          balance: { increment: total },
        },
      });
    }

    return res.status(200).json({ sale });
  } catch (error) {
    console.error("Error al crear venta:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

/**
 * Obtener todas las ventas
 */
export const getSales = async (req, res) => {
  try {
    const sales = await prisma.sale.findMany({
      include: {
        client: true,
        user: true,
        items: true,
        payments: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(sales);
  } catch (error) {
    console.error("Error al obtener ventas:", error);
    res.status(500).json({ message: "Error al obtener ventas" });
  }
};

/**
 * Obtener venta por ID
 */
export const getSaleById = async (req, res) => {
  try {
    const saleId = parseInt(req.params.id);

    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        client: true,
        user: true,
        items: true,
        payments: true,
      },
    });

    if (!sale) {
      return res.status(404).json({ message: "Venta no encontrada" });
    }

    res.json(sale);
  } catch (error) {
    console.error("Error al obtener venta:", error);
    res.status(500).json({ message: "Error interno del servidor" });
  }
};

/**
 * Actualizar venta (estado, descuento, recargo)
 */
export const updateSale = async (req, res) => {
  try {
    const { status, discount, surcharge } = req.body;
    const saleId = parseInt(req.params.id);

    const sale = await prisma.sale.update({
      where: { id: saleId },
      data: { status, discount, surcharge },
      include: {
        client: true,
        user: true,
        items: true,
        payments: true,
      },
    });

    res.json(sale);
  } catch (error) {
    console.error("Error al actualizar venta:", error);
    res.status(500).json({ message: "Error interno del servidor" });
  }
};

/**
 * Cancelar venta (restaura stock)
 */
export const cancelSale = async (req, res) => {
  try {
    const saleId = parseInt(req.params.id);
    const userId = req.user.id;

    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: { items: true },
    });

    if (!sale) {
      return res.status(404).json({ message: "Venta no encontrada" });
    }

    if (sale.status === "CANCELLED") {
      return res.status(400).json({ message: "La venta ya está cancelada" });
    }

    for (const item of sale.items) {
      await prisma.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.qty } },
      });

      await prisma.stockMovement.create({
        data: {
          productId: item.productId,
          type: "RETURN",
          qty: item.qty,
          reason: `Cancelación de venta #${sale.number}`,
          userId,
        },
      });
    }

    const updatedSale = await prisma.sale.update({
      where: { id: saleId },
      data: { status: "CANCELLED" },
      include: {
        client: true,
        user: true,
        items: true,
      },
    });

    res.json({
      message: "Venta cancelada correctamente",
      sale: updatedSale,
    });
  } catch (error) {
    console.error("Error al cancelar venta:", error);
    res.status(500).json({ message: "Error interno del servidor" });
  }
};

/**
 * Eliminar venta (uso administrativo)
 */
export const deleteSale = async (req, res) => {
  try {
    const saleId = parseInt(req.params.id);

    await prisma.payment.deleteMany({ where: { saleId } });
    await prisma.saleItem.deleteMany({ where: { saleId } });
    await prisma.sale.delete({ where: { id: saleId } });

    res.json({ message: "Venta eliminada permanentemente" });
  } catch (error) {
    console.error("Error al eliminar venta:", error);
    res.status(500).json({ message: "Error interno del servidor" });
  }
};

/**
 * Reporte JSON de ventas
 */
export const getSalesReport = async (req, res) => {
  try {
    const { from, to } = req.query;

    const sales = await prisma.sale.findMany({
      where: {
        createdAt: {
          gte: new Date(from),
          lte: new Date(to),
        },
      },
      include: {
        client: true,
        user: true,
        items: true,
        payments: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ sales });
  } catch (error) {
    console.error("Error al traer ventas:", error);
    res.status(500).json({ message: "Error interno" });
  }
};

/**
 * Descargar reporte PDF
 */
export const downloadSalesReport = async (req, res) => {
  try {
    let { from, to } = req.query;

    if (!from) from = dayjs().startOf("day").toISOString();
    if (!to) to = dayjs().endOf("day").toISOString();

    const sales = await prisma.sale.findMany({
      where: {
        createdAt: {
          gte: new Date(from),
          lte: new Date(to),
        },
      },
      include: {
        client: true,
        user: true,
        items: true,
        payments: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const totalSales = sales.reduce((sum, s) => sum + s.total, 0);
    const totalItems = sales.reduce(
      (sum, s) => sum + s.items.reduce((a, i) => a + i.qty, 0),
      0
    );

    const totalByPayment = {};
    sales.forEach((s) => {
      s.payments.forEach((p) => {
        totalByPayment[p.type] =
          (totalByPayment[p.type] || 0) + p.amount;
      });
    });

    const pdf = generateSalesReportPDF(sales, {
      totalSales,
      totalItems,
      totalByPayment,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.send(pdf);
  } catch (error) {
    console.error("Error generando PDF:", error);
    res.status(500).json({ message: "Error generando reporte" });
  }
};
