import express from "express"
import { getChats, getChatById, createChat, sendMessage } from "../controllers/chatController.js"
import { authenticate } from "../middleware/auth.js"

const router = express.Router()

router.get("/", authenticate, getChats)
router.post("/", authenticate, createChat)
router.get("/:chatId", authenticate, getChatById)
router.post("/:chatId/messages", authenticate, sendMessage)

export default router
