import jwt from "jsonwebtoken"
import User from "../models/User.js"
import Astrologer from "../models/Astrologer.js"
import Chat from "../models/Chat.js"
import Call from "../models/Call.js"

const connectedUsers = new Map()
const activeCalls = new Map()
const astrologerStatus = new Map()

export const socketHandler = (io) => {
  // Socket authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token
      if (!token) {
        return next(new Error("Authentication error"))
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET || "your-secret-key")
      const user = await User.findById(decoded.userId).select("-password")
      if (!user) {
        return next(new Error("User not found"))
      }

      socket.userId = user._id.toString()
      socket.user = user
      next()
    } catch (error) {
      next(new Error("Authentication error"))
    }
  })

  io.on("connection", async (socket) => {
    console.log(`User connected: ${socket.user.name} (${socket.userId})`)

    // Store user connection
    connectedUsers.set(socket.userId, {
      socketId: socket.id,
      user: socket.user,
    })

    // Update user online status
    await User.findByIdAndUpdate(socket.userId, {
      isOnline: true,
      lastSeen: new Date(),
      socketId: socket.id,
    })

    // Check if user is an astrologer and update their availability
    const astrologerProfile = await Astrologer.findOne({ userId: socket.userId })
    if (astrologerProfile && astrologerProfile.isVerified) {
      astrologerStatus.set(socket.userId, {
        isOnline: true,
        isAvailable: astrologerProfile.isAvailable,
        isVerified: astrologerProfile.isVerified,
        inCall: false,
      })

      socket.broadcast.emit("astrologer_status_update", {
        astrologerId: socket.userId,
        isOnline: true,
        isAvailable: astrologerProfile.isAvailable,
        isVerified: astrologerProfile.isVerified,
        inCall: false,
      })
    }

    // Join user to their personal room
    socket.join(socket.userId)

    // Broadcast user online status
    socket.broadcast.emit("user_online", {
      userId: socket.userId,
      user: socket.user,
    })

    // Send current online astrologers to newly connected user
    const onlineAstrologers = Array.from(astrologerStatus.entries()).map(([userId, status]) => ({
      astrologerId: userId,
      ...status,
    }))
    socket.emit("online_astrologers", onlineAstrologers)

    // Handle astrologer availability toggle
    socket.on("toggle_availability", async (data) => {
      try {
        const astrologerProfile = await Astrologer.findOne({ userId: socket.userId })
        if (!astrologerProfile || !astrologerProfile.isVerified) {
          socket.emit("availability_error", { error: "Not authorized or not verified" })
          return
        }

        const newAvailability = !astrologerProfile.isAvailable
        await Astrologer.findOneAndUpdate({ userId: socket.userId }, { isAvailable: newAvailability })

        const currentStatus = astrologerStatus.get(socket.userId) || {}
        astrologerStatus.set(socket.userId, {
          ...currentStatus,
          isAvailable: newAvailability,
        })

        io.emit("astrologer_status_update", {
          astrologerId: socket.userId,
          isOnline: true,
          isAvailable: newAvailability,
          isVerified: astrologerProfile.isVerified,
          inCall: currentStatus.inCall || false,
        })

        socket.emit("availability_updated", { isAvailable: newAvailability })
      } catch (error) {
        console.error("Toggle availability error:", error)
        socket.emit("availability_error", { error: "Failed to update availability" })
      }
    })

    // Handle joining chat rooms
    socket.on("join_chat", async (chatId) => {
      try {
        const chat = await Chat.findById(chatId)
        if (chat && chat.participants.includes(socket.userId)) {
          socket.join(chatId)
          console.log(`User ${socket.user.name} joined chat ${chatId}`)
        }
      } catch (error) {
        console.error("Join chat error:", error)
      }
    })

    // Handle sending messages
    socket.on("send_message", async (data) => {
      try {
        const { chatId, content, messageType = "text" } = data
        const chat = await Chat.findById(chatId)
        if (!chat || !chat.participants.includes(socket.userId)) {
          return
        }

        const message = {
          sender: socket.userId,
          content,
          messageType,
          timestamp: new Date(),
        }

        chat.messages.push(message)
        chat.lastMessage = {
          content,
          sender: socket.userId,
          timestamp: new Date(),
        }

        await chat.save()
        await chat.populate("messages.sender", "name avatar")

        const newMessage = chat.messages[chat.messages.length - 1]
        io.to(chatId).emit("new_message", {
          chatId,
          message: newMessage,
        })
      } catch (error) {
        console.error("Send message error:", error)
        socket.emit("message_error", { error: "Failed to send message" })
      }
    })

    // Handle typing indicators
    socket.on("typing_start", (data) => {
      const { chatId } = data
      socket.to(chatId).emit("user_typing", {
        userId: socket.userId,
        userName: socket.user.name,
      })
    })

    socket.on("typing_stop", (data) => {
      const { chatId } = data
      socket.to(chatId).emit("user_stop_typing", {
        userId: socket.userId,
      })
    })

    // Handle call initiation
    socket.on("initiate_call", async (data) => {
      try {
        const { receiverId, callType, callId } = data
        console.log(`Call initiation request: ${socket.userId} -> ${receiverId}`)

        const receiverConnection = connectedUsers.get(receiverId)
        if (!receiverConnection) {
          socket.emit("call_error", { error: "User is not online" })
          return
        }

        const astrologerStatusData = astrologerStatus.get(receiverId)
        if (!astrologerStatusData || !astrologerStatusData.isOnline || !astrologerStatusData.isAvailable) {
          socket.emit("call_error", { error: "Astrologer is not available for calls" })
          return
        }

        if (astrologerStatusData.inCall) {
          socket.emit("astrologer_busy", {
            error: "Astrologer is currently busy in another call",
            receiverId,
          })
          return
        }

        const callerInCall = Array.from(activeCalls.values()).some((call) => call.participants.includes(socket.userId))
        if (callerInCall) {
          socket.emit("call_error", { error: "You are already in a call" })
          return
        }

        // Update call status to ringing
        await Call.findByIdAndUpdate(callId, { status: "ringing" })

        // Store active call
        activeCalls.set(callId, {
          participants: [socket.userId, receiverId],
          status: "ringing",
          startTime: new Date(),
          callType,
          caller: socket.userId,
          receiver: receiverId,
        })

        // Update astrologer status to in call
        astrologerStatus.set(receiverId, {
          ...astrologerStatusData,
          inCall: true,
        })

        // Broadcast astrologer status update
        io.emit("astrologer_status_update", {
          astrologerId: receiverId,
          isOnline: true,
          isAvailable: astrologerStatusData.isAvailable,
          isVerified: astrologerStatusData.isVerified,
          inCall: true,
        })

        // Send incoming call to receiver
        io.to(receiverConnection.socketId).emit("incoming_call", {
          callId,
          caller: socket.user,
          callType,
        })

        console.log(`Call initiated from ${socket.user.name} to ${receiverConnection.user.name}`)
      } catch (error) {
        console.error("Initiate call error:", error)
        socket.emit("call_error", { error: "Failed to initiate call" })
      }
    })

    // Handle call response
    socket.on("call_response", async (data) => {
      try {
        const { callId, response } = data
        console.log(`Call response: ${response} for call ${callId}`)

        const call = await Call.findById(callId).populate([
          { path: "caller", select: "name avatar email" },
          { path: "receiver", select: "name avatar email" },
        ])

        if (!call) {
          socket.emit("call_error", { error: "Call not found" })
          return
        }

        const callerConnection = connectedUsers.get(call.caller._id.toString())
        const activeCall = activeCalls.get(callId)

        if (response === "accept") {
          call.status = "accepted"
          call.startTime = new Date()
          await call.save()

          if (activeCall) {
            activeCall.status = "accepted"
          }

          const roomId = `call_${callId}`
          socket.join(roomId)

          if (callerConnection) {
            const callerSocket = io.sockets.sockets.get(callerConnection.socketId)
            if (callerSocket) {
              callerSocket.join(roomId)
            }

            // Emit call accepted to both participants with complete call data
            io.to(roomId).emit("call_accepted", {
              callId,
              roomId,
              participants: [call.caller, call.receiver],
              caller: call.caller,
              receiver: call.receiver,
              callType: call.callType,
              status: "accepted",
            })
          }
        } else {
          call.status = "rejected"
          call.endTime = new Date()
          await call.save()

          activeCalls.delete(callId)

          const astrologerStatusData = astrologerStatus.get(socket.userId)
          if (astrologerStatusData) {
            astrologerStatus.set(socket.userId, {
              ...astrologerStatusData,
              inCall: false,
            })

            io.emit("astrologer_status_update", {
              astrologerId: socket.userId,
              isOnline: true,
              isAvailable: astrologerStatusData.isAvailable,
              isVerified: astrologerStatusData.isVerified,
              inCall: false,
            })
          }

          if (callerConnection) {
            io.to(callerConnection.socketId).emit("call_rejected", {
              callId,
              reason: "Call rejected by receiver",
            })
          }
        }
      } catch (error) {
        console.error("Call response error:", error)
        socket.emit("call_error", { error: "Failed to respond to call" })
      }
    })

    // Handle call end
    socket.on("end_call", async (data) => {
      try {
        const { callId } = data
        console.log(`Ending call: ${callId}`)

        const call = await Call.findById(callId)
        if (call) {
          call.status = "ended"
          call.endTime = new Date()
          if (call.startTime) {
            call.duration = Math.floor((call.endTime - call.startTime) / 1000)
          }
          await call.save()

          const activeCall = activeCalls.get(callId)
          activeCalls.delete(callId)

          if (activeCall) {
            activeCall.participants.forEach((participantId) => {
              const astrologerStatusData = astrologerStatus.get(participantId)
              if (astrologerStatusData) {
                astrologerStatus.set(participantId, {
                  ...astrologerStatusData,
                  inCall: false,
                })

                io.emit("astrologer_status_update", {
                  astrologerId: participantId,
                  isOnline: true,
                  isAvailable: astrologerStatusData.isAvailable,
                  isVerified: astrologerStatusData.isVerified,
                  inCall: false,
                })
              }
            })
          }

          const roomId = `call_${callId}`
          io.to(roomId).emit("call_ended", { callId })

          // Make all sockets leave the room
          const socketsInRoom = await io.in(roomId).fetchSockets()
          socketsInRoom.forEach((socket) => {
            socket.leave(roomId)
          })
        }
      } catch (error) {
        console.error("End call error:", error)
      }
    })

    // Handle WebRTC signaling
    socket.on("webrtc_offer", (data) => {
      const { callId, offer, targetUserId } = data
      console.log(`WebRTC offer from ${socket.userId} to ${targetUserId} for call ${callId}`)
      console.log("Offer type:", offer?.type)

      const targetConnection = connectedUsers.get(targetUserId)
      if (targetConnection) {
        console.log(`Forwarding offer to ${targetUserId}`)
        io.to(targetConnection.socketId).emit("webrtc_offer", {
          callId,
          offer,
          fromUserId: socket.userId,
        })
      } else {
        console.error(`Target user ${targetUserId} not found in connected users`)
      }
    })

    socket.on("webrtc_answer", (data) => {
      const { callId, answer, targetUserId } = data
      console.log(`WebRTC answer from ${socket.userId} to ${targetUserId} for call ${callId}`)
      console.log("Answer type:", answer?.type)

      const targetConnection = connectedUsers.get(targetUserId)
      if (targetConnection) {
        console.log(`Forwarding answer to ${targetUserId}`)
        io.to(targetConnection.socketId).emit("webrtc_answer", {
          callId,
          answer,
          fromUserId: socket.userId,
        })
      } else {
        console.error(`Target user ${targetUserId} not found in connected users`)
      }
    })

    socket.on("webrtc_ice_candidate", (data) => {
      const { callId, candidate, targetUserId } = data
      console.log(`ICE candidate from ${socket.userId} to ${targetUserId} for call ${callId}`)

      const targetConnection = connectedUsers.get(targetUserId)
      if (targetConnection) {
        io.to(targetConnection.socketId).emit("webrtc_ice_candidate", {
          callId,
          candidate,
          fromUserId: socket.userId,
        })
      } else {
        console.error(`Target user ${targetUserId} not found in connected users`)
      }
    })

    // Handle disconnect
    socket.on("disconnect", async () => {
      console.log(`User disconnected: ${socket.user.name} (${socket.userId})`)

      connectedUsers.delete(socket.userId)

      await User.findByIdAndUpdate(socket.userId, {
        isOnline: false,
        lastSeen: new Date(),
        socketId: "",
      })

      if (astrologerStatus.has(socket.userId)) {
        astrologerStatus.delete(socket.userId)
        socket.broadcast.emit("astrologer_status_update", {
          astrologerId: socket.userId,
          isOnline: false,
          isAvailable: false,
          isVerified: false,
          inCall: false,
        })
      }

      socket.broadcast.emit("user_offline", {
        userId: socket.userId,
      })

      // End any active calls
      try {
        const userActiveCalls = Array.from(activeCalls.entries()).filter(([callId, call]) =>
          call.participants.includes(socket.userId),
        )

        for (const [callId, activeCall] of userActiveCalls) {
          const call = await Call.findById(callId)
          if (call) {
            call.status = "ended"
            call.endTime = new Date()
            if (call.startTime) {
              call.duration = Math.floor((call.endTime - call.startTime) / 1000)
            }
            await call.save()
          }

          activeCalls.delete(callId)

          activeCall.participants.forEach((participantId) => {
            if (participantId !== socket.userId) {
              const astrologerStatusData = astrologerStatus.get(participantId)
              if (astrologerStatusData) {
                astrologerStatus.set(participantId, {
                  ...astrologerStatusData,
                  inCall: false,
                })

                io.emit("astrologer_status_update", {
                  astrologerId: participantId,
                  isOnline: true,
                  isAvailable: astrologerStatusData.isAvailable,
                  isVerified: astrologerStatusData.isVerified,
                  inCall: false,
                })
              }
            }
          })

          const otherParticipantId = activeCall.participants.find((id) => id !== socket.userId)
          const otherConnection = connectedUsers.get(otherParticipantId)
          if (otherConnection) {
            io.to(otherConnection.socketId).emit("call_ended", {
              callId: callId,
              reason: "Other user disconnected",
            })
          }
        }
      } catch (error) {
        console.error("Error handling disconnect:", error)
      }
    })
  })

  // Utility functions
  io.getOnlineUsers = () => {
    return Array.from(connectedUsers.values()).map((conn) => ({
      userId: conn.user._id,
      user: conn.user,
    }))
  }

  io.getOnlineAstrologers = () => {
    return Array.from(astrologerStatus.entries()).map(([userId, status]) => ({
      astrologerId: userId,
      ...status,
    }))
  }

  io.isUserInCall = (userId) => {
    return Array.from(activeCalls.values()).some((call) => call.participants.includes(userId))
  }
}
