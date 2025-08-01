import User from "../models/User.js"
import Astrologer from "../models/Astrologer.js"
import Booking from "../models/Booking.js"

export const getAstrologers = async (req, res) => {
  try {
    const { page = 1, limit = 10, specialization, isOnline } = req.query
    const query = { isVerified: true }

    if (specialization) {
      query.specializations = { $in: [specialization] }
    }

    const astrologers = await Astrologer.find(query)
      .populate({
        path: "userId",
        select: "name avatar isOnline lastSeen",
        match: isOnline === "true" ? { isOnline: true } : {},
      })
      .sort({ "userId.isOnline": -1, "rating.average": -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)

    // Filter out astrologers whose userId didn't match the query
    const filteredAstrologers = astrologers.filter((astrologer) => astrologer.userId)

    res.json({
      astrologers: filteredAstrologers,
      totalPages: Math.ceil((await Astrologer.countDocuments(query)) / limit),
      currentPage: page,
    })
  } catch (error) {
    console.error("Get astrologers error:", error)
    res.status(500).json({ message: "Failed to get astrologers", error: error.message })
  }
}

export const getAstrologerById = async (req, res) => {
  try {
    const { id } = req.params
    const astrologer = await Astrologer.findOne({ userId: id }).populate("userId", "name avatar isOnline lastSeen")

    if (!astrologer) {
      return res.status(404).json({ message: "Astrologer not found" })
    }

    res.json({ astrologer })
  } catch (error) {
    console.error("Get astrologer error:", error)
    res.status(500).json({ message: "Failed to get astrologer", error: error.message })
  }
}

export const updateAstrologerProfile = async (req, res) => {
  try {
    const { specializations, experience, languages, bio, consultationFee, workingHours, isAvailable } = req.body

    const astrologer = await Astrologer.findOneAndUpdate(
      { userId: req.user._id },
      {
        specializations,
        experience,
        languages,
        bio,
        consultationFee,
        workingHours,
        isAvailable,
      },
      { new: true, runValidators: true },
    ).populate("userId", "name email avatar")

    if (!astrologer) {
      return res.status(404).json({ message: "Astrologer profile not found" })
    }

    res.json({
      message: "Astrologer profile updated successfully",
      astrologer,
    })
  } catch (error) {
    console.error("Update astrologer profile error:", error)
    res.status(500).json({ message: "Failed to update profile", error: error.message })
  }
}

export const toggleAvailability = async (req, res) => {
  try {
    const astrologer = await Astrologer.findOne({ userId: req.user._id })
    if (!astrologer) {
      return res.status(404).json({ message: "Astrologer profile not found" })
    }

    if (!astrologer.isVerified) {
      return res.status(403).json({ message: "Profile must be verified to toggle availability" })
    }

    astrologer.isAvailable = !astrologer.isAvailable
    await astrologer.save()

    // Update user online status
    await User.findByIdAndUpdate(req.user._id, {
      isOnline: astrologer.isAvailable,
    })

    res.json({
      message: `Availability ${astrologer.isAvailable ? "enabled" : "disabled"}`,
      isAvailable: astrologer.isAvailable,
    })
  } catch (error) {
    console.error("Toggle availability error:", error)
    res.status(500).json({ message: "Failed to toggle availability", error: error.message })
  }
}

export const getAstrologerStats = async (req, res) => {
  try {
    const astrologer = await Astrologer.findOne({ userId: req.user._id })
    if (!astrologer) {
      return res.status(404).json({ message: "Astrologer profile not found" })
    }

    const totalBookings = await Booking.countDocuments({ astrologer: req.user._id })
    const completedBookings = await Booking.countDocuments({
      astrologer: req.user._id,
      status: "completed",
    })
    const upcomingBookings = await Booking.countDocuments({
      astrologer: req.user._id,
      status: "scheduled",
      scheduledDate: { $gte: new Date() },
    })

    res.json({
      stats: {
        totalConsultations: astrologer.totalConsultations,
        rating: astrologer.rating,
        totalBookings,
        completedBookings,
        upcomingBookings,
        isVerified: astrologer.isVerified,
        verificationStatus: astrologer.verificationStatus,
      },
    })
  } catch (error) {
    console.error("Get astrologer stats error:", error)
    res.status(500).json({ message: "Failed to get stats", error: error.message })
  }
}
