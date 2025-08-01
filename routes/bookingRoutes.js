import express from "express"
import {
  createBooking,
  getBookings,
  updateBookingStatus,
  addBookingReview,
  getBookedTimeSlots,
} from "../controllers/bookingController.js"
import { authenticate } from "../middleware/auth.js"

const router = express.Router()

router.post("/", authenticate, createBooking)
router.get("/", authenticate, getBookings)
router.get("/booked-slots", authenticate, getBookedTimeSlots)
router.patch("/:bookingId/status", authenticate, updateBookingStatus)
router.post("/:bookingId/review", authenticate, addBookingReview)

export default router
