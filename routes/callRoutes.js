import express from "express"
import { initiateCall, respondToCall, endCall, getCallHistory, getCallById } from "../controllers/callController.js"
import { authenticate } from "../middleware/auth.js"

const router = express.Router()

router.post("/initiate", authenticate, initiateCall)
router.get("/:callId", authenticate, getCallById)
router.patch("/:callId/respond", authenticate, respondToCall)
router.patch("/:callId/end", authenticate, endCall)
router.get("/history", authenticate, getCallHistory)

export default router
