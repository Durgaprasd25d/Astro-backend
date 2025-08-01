import Call from "../models/Call.js"
import User from "../models/User.js"
import Astrologer from "../models/Astrologer.js"

export const initiateCall = async (req, res) => {
  try {
    const { receiverId, callType } = req.body

    // Check if receiver exists and is online
    const receiver = await User.findById(receiverId)
    if (!receiver) {
      return res.status(404).json({ message: "Receiver not found" })
    }

    if (!receiver.isOnline) {
      return res.status(400).json({ message: "Receiver is not online" })
    }

    // Check if receiver is an astrologer and available
    if (receiver.role === "astrologer") {
      const astrologer = await Astrologer.findOne({ userId: receiverId })
      if (!astrologer || !astrologer.isAvailable) {
        return res.status(400).json({ message: "Astrologer is not available" })
      }
    }

    // Clean up stale calls (older than 15 minutes)
    await Call.updateMany(
      {
        status: { $in: ["initiated", "ringing"] },
        createdAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) },
      },
      { status: "ended" },
    )

    // Check for existing active calls
    const existingCall = await Call.findOne({
      $or: [
        { caller: req.user._id, status: { $in: ["initiated", "ringing", "accepted"] } },
        { receiver: req.user._id, status: { $in: ["initiated", "ringing", "accepted"] } },
        { caller: receiverId, status: { $in: ["initiated", "ringing", "accepted"] } },
        { receiver: receiverId, status: { $in: ["initiated", "ringing", "accepted"] } },
      ],
    })

    // if (existingCall) {
    //   if (existingCall.receiver.toString() === receiverId || existingCall.caller.toString() === receiverId) {
    //     return res.status(400).json({ message: "Astrologer is currently busy in another call" })
    //   }
    //   return res.status(400).json({ message: "You are already in a call" })
    // }

    const call = new Call({
      caller: req.user._id,
      receiver: receiverId,
      callType,
      status: "initiated",
    })

    await call.save()
    await call.populate([
      { path: "caller", select: "name avatar email" },
      { path: "receiver", select: "name avatar email" },
    ])

    res.status(201).json({ call })
  } catch (error) {
    console.error("Initiate call error:", error)
    res.status(500).json({ message: "Failed to initiate call", error: error.message })
  }
}

export const respondToCall = async (req, res) => {
  try {
    const { callId } = req.params
    const { response } = req.body // 'accept' or 'reject'

    const call = await Call.findById(callId)
    if (!call) {
      return res.status(404).json({ message: "Call not found" })
    }

    if (call.receiver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Access denied" })
    }

    if (call.status !== "initiated" && call.status !== "ringing") {
      return res.status(400).json({ message: "Call cannot be responded to" })
    }

    if (response === "accept") {
      call.status = "accepted"
      call.startTime = new Date()
    } else if (response === "reject") {
      call.status = "rejected"
      call.endTime = new Date()
    }

    await call.save()
    await call.populate([
      { path: "caller", select: "name avatar email" },
      { path: "receiver", select: "name avatar email" },
    ])

    res.json({ call })
  } catch (error) {
    console.error("Respond to call error:", error)
    res.status(500).json({ message: "Failed to respond to call", error: error.message })
  }
}

export const endCall = async (req, res) => {
  try {
    const { callId } = req.params

    const call = await Call.findById(callId)
    if (!call) {
      return res.status(404).json({ message: "Call not found" })
    }

    const isParticipant =
      call.caller.toString() === req.user._id.toString() || call.receiver.toString() === req.user._id.toString()

    if (!isParticipant) {
      return res.status(403).json({ message: "Access denied" })
    }

    call.status = "ended"
    call.endTime = new Date()

    if (call.startTime) {
      call.duration = Math.floor((call.endTime - call.startTime) / 1000)
    }

    await call.save()
    await call.populate([
      { path: "caller", select: "name avatar email" },
      { path: "receiver", select: "name avatar email" },
    ])

    res.json({ call })
  } catch (error) {
    console.error("End call error:", error)
    res.status(500).json({ message: "Failed to end call", error: error.message })
  }
}

export const getCallById = async (req, res) => {
  try {
    const { callId } = req.params

    const call = await Call.findById(callId).populate([
      { path: "caller", select: "name avatar email" },
      { path: "receiver", select: "name avatar email" },
    ])

    if (!call) {
      return res.status(404).json({ message: "Call not found" })
    }

    const isParticipant =
      call.caller._id.toString() === req.user._id.toString() || call.receiver._id.toString() === req.user._id.toString()

    if (!isParticipant) {
      return res.status(403).json({ message: "Access denied" })
    }

    res.json({ call })
  } catch (error) {
    console.error("Get call error:", error)
    res.status(500).json({ message: "Failed to get call", error: error.message })
  }
}

export const getCallHistory = async (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query

    const calls = await Call.find({
      $or: [{ caller: req.user._id }, { receiver: req.user._id }],
    })
      .populate([
        { path: "caller", select: "name avatar email" },
        { path: "receiver", select: "name avatar email" },
      ])
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)

    const totalCalls = await Call.countDocuments({
      $or: [{ caller: req.user._id }, { receiver: req.user._id }],
    })

    res.json({
      calls,
      totalPages: Math.ceil(totalCalls / limit),
      currentPage: page,
    })
  } catch (error) {
    console.error("Get call history error:", error)
    res.status(500).json({ message: "Failed to get call history", error: error.message })
  }
}
