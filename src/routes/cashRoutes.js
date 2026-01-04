import express from "express";
import {
  openCashRegister,
  getOpenCashRegister,
  getCashRegisters,
} from "../controllers/cashRegister.controller.js";
import authMiddleware from "../middlewares/auth.middleware.js";

const router = express.Router();

router.post("/open", authMiddleware, openCashRegister);
router.get("/open", authMiddleware, getOpenCashRegister);
router.get("/", authMiddleware, getCashRegisters);

export default router;
