import prisma from "../prismaClient.js";

/**
 * 🔓 Abrir caja
 * - Un usuario solo puede tener UNA caja abierta
 * - Se registra monto inicial
 */
export const openCashRegister = async (req, res) => {
  const { openingAmount } = req.body;
  const userId = req.user.id;

  if (openingAmount === undefined || openingAmount < 0) {
    return res.status(400).json({
      message: "El monto de apertura es obligatorio y no puede ser negativo",
    });
  }

  try {
    // Verificar si ya hay una caja abierta
    const existingOpenCash = await prisma.cashRegister.findFirst({
      where: {
        userId,
        status: "OPEN",
      },
    });

    if (existingOpenCash) {
      return res.status(400).json({
        message: "Ya existe una caja abierta para este usuario",
        cashRegister: existingOpenCash,
      });
    }

    const cashRegister = await prisma.cashRegister.create({
      data: {
        userId,
        openingAmount,
        status: "OPEN",
      },
    });

    res.status(201).json({
      message: "Caja abierta correctamente",
      cashRegister,
    });
  } catch (error) {
    console.error("Error al abrir caja:", error);
    res.status(500).json({
      message: "Error interno al abrir caja",
    });
  }
};

/**
 * 🔍 Obtener caja abierta del usuario
 */
export const getOpenCashRegister = async (req, res) => {
  const userId = req.user.id;

  try {
    const cashRegister = await prisma.cashRegister.findFirst({
      where: {
        userId,
        status: "OPEN",
      },
      include: {
        sales: true,
      },
    });

    if (!cashRegister) {
      return res.status(404).json({
        message: "No hay una caja abierta",
      });
    }

    res.json(cashRegister);
  } catch (error) {
    console.error("Error al obtener caja abierta:", error);
    res.status(500).json({
      message: "Error interno al obtener caja",
    });
  }
};

/**
 * 📋 Listar cajas (admin / histórico)
 */
export const getCashRegisters = async (req, res) => {
  try {
    const cashRegisters = await prisma.cashRegister.findMany({
      include: {
        user: true,
        sales: true,
      },
      orderBy: {
        openedAt: "desc",
      },
    });

    res.json(cashRegisters);
  } catch (error) {
    console.error("Error al listar cajas:", error);
    res.status(500).json({
      message: "Error interno al listar cajas",
    });
  }
};
