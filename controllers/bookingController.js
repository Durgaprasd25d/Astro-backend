import Booking from "../models/Booking.js"
import Astrologer from "../models/Astrologer.js"
import { io } from "../server.js"

export const createBooking = async (req, res) => {
  try {
    const { astrologerId, consultationType, scheduledDate, scheduledTime, duration = 30, notes } = req.body

    // Validate astrologer
    const astrologer = await Astrologer.findOne({ userId: astrologerId })
    if (!astrologer || !astrologer.isVerified) {
      return res.status(400).json({ message: "Astrologer not found or not verified" })
    }

    // Check for conflicting bookings
    const conflictingBooking = await Booking.findOne({
      astrologer: astrologerId,
      scheduledDate: new Date(scheduledDate),
      scheduledTime,
      status: { $in: ["scheduled", "confirmed"] },
    })

    if (conflictingBooking) {
      return res.status(400).json({ message: "Time slot is already booked" })
    }

    // Calculate cost
    const cost = astrologer.consultationFee[consultationType] * (duration / 60)

    const booking = new Booking({
      user: req.user._id,
      astrologer: astrologerId,
      consultationType,
      scheduledDate: new Date(scheduledDate),
      scheduledTime,
      duration,
      cost,
      notes,
    })

    await booking.save()
    await booking.populate([
      { path: "user", select: "name avatar email" },
      { path: "astrologer", select: "name avatar email" },
    ])

    // Send real-time notification to astrologer
    if (io) {
      io.to(astrologerId).emit("new_booking", {
        booking,
        message: `New booking from ${booking.user.name}`,
      })
    }

    res.status(201).json({
      message: "Booking created successfully",
      booking,
    })
  } catch (error) {
    console.error("Create booking error:", error)
    res.status(500).json({ message: "Failed to create booking", error: error.message })
  }
}

export const getBookings = async (req, res) => {
  try {
    const { status, upcoming } = req.query
    const query = {}

    if (req.user.role === "user") {
      query.user = req.user._id
    } else if (req.user.role === "astrologer") {
      query.astrologer = req.user._id
    }

    if (status) {
      query.status = status
    }

    if (upcoming === "true") {
      query.scheduledDate = { $gte: new Date() }
      query.status = { $in: ["scheduled", "confirmed"] }
    }

    const bookings = await Booking.find(query)
      .populate("user", "name avatar email phone")
      .populate("astrologer", "name avatar email phone")
      .sort({ scheduledDate: 1, scheduledTime: 1 })

    res.json({ bookings })
  } catch (error) {
    console.error("Get bookings error:", error)
    res.status(500).json({ message: "Failed to get bookings", error: error.message })
  }
}

export const updateBookingStatus = async (req, res) => {
  try {
    const { bookingId } = req.params
    const { status, cancellationReason } = req.body

    const booking = await Booking.findById(bookingId)
    if (!booking) {
      return res.status(404).json({ message: "Booking not found" })
    }

    // Check permissions
    const isOwner = booking.user.toString() === req.user._id.toString()
    const isAstrologer = booking.astrologer.toString() === req.user._id.toString()

    if (!isOwner && !isAstrologer) {
      return res.status(403).json({ message: "Access denied" })
    }

    booking.status = status
    if (cancellationReason) {
      booking.cancellationReason = cancellationReason
    }

    await booking.save()

    // Populate after save with correct syntax
    await booking.populate([
      { path: "user", select: "name avatar email" },
      { path: "astrologer", select: "name avatar email" },
    ])

    // Send notification to the other party
    const otherPartyId = isOwner ? booking.astrologer.toString() : booking.user.toString()
    if (io) {
      io.to(otherPartyId).emit("booking_status_updated", {
        booking,
        message: `Booking ${status} by ${req.user.name}`,
      })
    }

    res.json({
      message: "Booking status updated successfully",
      booking,
    })
  } catch (error) {
    console.error("Update booking status error:", error)
    res.status(500).json({ message: "Failed to update booking status", error: error.message })
  }
}

export const addBookingReview = async (req, res) => {
  try {
    const { bookingId } = req.params
    const { rating, review } = req.body

    const booking = await Booking.findById(bookingId)
    if (!booking) {
      return res.status(404).json({ message: "Booking not found" })
    }

    if (booking.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Access denied" })
    }

    if (booking.status !== "completed") {
      return res.status(400).json({ message: "Can only review completed bookings" })
    }

    booking.rating = rating
    booking.review = review
    await booking.save()

    // Update astrologer rating
    const astrologer = await Astrologer.findOne({ userId: booking.astrologer })
    if (astrologer) {
      const totalRating = astrologer.rating.average * astrologer.rating.count + rating
      astrologer.rating.count += 1
      astrologer.rating.average = totalRating / astrologer.rating.count
      await astrologer.save()
    }

    res.json({
      message: "Review added successfully",
      booking,
    })
  } catch (error) {
    console.error("Add booking review error:", error)
    res.status(500).json({ message: "Failed to add review", error: error.message })
  }
}

export const getBookedTimeSlots = async (req, res) => {
  try {
    const { astrologerId, date } = req.query

    const bookings = await Booking.find({
      astrologer: astrologerId,
      scheduledDate: new Date(date),
      status: { $in: ["scheduled", "confirmed"] },
    }).select("scheduledTime")

    const bookedSlots = bookings.map((booking) => booking.scheduledTime)

    res.json({ bookedSlots })
  } catch (error) {
    console.error("Get booked time slots error:", error)
    res.status(500).json({ message: "Failed to get booked time slots", error: error.message })
  }
}
