import express from "express"
import {
  getAstrologers,
  getAstrologerById,
  updateAstrologerProfile,
  toggleAvailability,
  getAstrologerStats,
} from "../controllers/astrologerController.js"
import { authenticate, authorize } from "../middleware/auth.js"

const router = express.Router()

router.get("/", authenticate, getAstrologers)
router.get("/stats", authenticate, authorize("astrologer"), getAstrologerStats)
router.get("/:id", authenticate, getAstrologerById)
router.put("/profile", authenticate, authorize("astrologer"), updateAstrologerProfile)
router.patch("/availability", authenticate, authorize("astrologer"), toggleAvailability)

export default router
