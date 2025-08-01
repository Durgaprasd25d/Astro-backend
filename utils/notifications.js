import { io } from "../server.js"
import Booking from "../models/Booking.js" // Declare the Booking variable

export const scheduleBookingReminders = () => {
  setInterval(
    async () => {
      try {
        const now = new Date()
        const reminderTime = new Date(now.getTime() + 30 * 60 * 1000) // 30 minutes from now

        const upcomingBookings = await Booking.find({
          scheduledDate: {
            $gte: new Date(now.toDateString()),
            $lt: new Date(reminderTime.toDateString()),
          },
          status: { $in: ["scheduled", "confirmed"] },
        })
          .populate("user", "name email")
          .populate("astrologer", "name email")

        for (const booking of upcomingBookings) {
          const bookingDateTime = new Date(`${booking.scheduledDate.toDateString()} ${booking.scheduledTime}`)
          const timeDiff = bookingDateTime.getTime() - now.getTime()

          // Send reminder 30 minutes before
          if (timeDiff > 0 && timeDiff <= 30 * 60 * 1000) {
            // Send to user
            if (io) {
              io.to(booking.user._id.toString()).emit("booking_reminder", {
                booking,
                message: `Your consultation with ${booking.astrologer.name} starts in 30 minutes`,
                type: "upcoming_booking",
              })

              // Send to astrologer
              io.to(booking.astrologer._id.toString()).emit("booking_reminder", {
                booking,
                message: `Your consultation with ${booking.user.name} starts in 30 minutes`,
                type: "upcoming_booking",
              })
            }
          }
        }
      } catch (error) {
        console.error("Error sending booking reminders:", error)
      }
    },
    5 * 60 * 1000,
  ) // Check every 5 minutes
}
