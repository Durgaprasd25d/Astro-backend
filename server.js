import express from "express"
import http from "http"
import { Server } from "socket.io"
import cors from "cors"
import dotenv from "dotenv"
import connectDB from "./config/database.js"
import authRoutes from "./routes/authRoutes.js"
import astrologerRoutes from "./routes/astrologerRoutes.js"
import chatRoutes from "./routes/chatRoutes.js"
import callRoutes from "./routes/callRoutes.js"
import bookingRoutes from "./routes/bookingRoutes.js"
import { socketHandler } from "./socket/socketHandler.js"
import { errorHandler } from "./middleware/errorHandler.js"

dotenv.config()

const app = express()
const server = http.createServer(app)
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST"],
    credentials: true,
  },
})

// Connect to MongoDB
connectDB()

// Middleware
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
  }),
)
app.use(express.json({ limit: "10mb" }))
app.use(express.urlencoded({ extended: true, limit: "10mb" }))

// Routes
app.use("/api/auth", authRoutes)
app.use("/api/astrologers", astrologerRoutes)
app.use("/api/chat", chatRoutes)
app.use("/api/calls", callRoutes)
app.use("/api/bookings", bookingRoutes)

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "OK", message: "AstroConnect Backend is running" })
})

// Socket.IO handler
socketHandler(io)

// Error handling middleware
app.use(errorHandler)

const PORT = process.env.PORT || 5000

server.listen(PORT, () => {
  console.log(`🚀 AstroConnect Backend running on port ${PORT}`)
})

export { io }
