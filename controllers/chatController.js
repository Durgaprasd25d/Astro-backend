import Chat from "../models/Chat.js"

export const getChats = async (req, res) => {
  try {
    const chats = await Chat.find({
      participants: req.user._id,
      isActive: true,
    })
      .populate("participants", "name avatar isOnline")
      .populate("lastMessage.sender", "name")
      .sort({ "lastMessage.timestamp": -1 })

    res.json({ chats })
  } catch (error) {
    console.error("Get chats error:", error)
    res.status(500).json({ message: "Failed to get chats", error: error.message })
  }
}

export const getChatById = async (req, res) => {
  try {
    const { chatId } = req.params

    const chat = await Chat.findById(chatId)
      .populate("participants", "name avatar isOnline")
      .populate("messages.sender", "name avatar")

    if (!chat) {
      return res.status(404).json({ message: "Chat not found" })
    }

    // Check if user is participant
    if (!chat.participants.some((p) => p._id.toString() === req.user._id.toString())) {
      return res.status(403).json({ message: "Access denied" })
    }

    // Mark messages as read
    chat.messages.forEach((message) => {
      if (message.sender._id.toString() !== req.user._id.toString() && !message.isRead) {
        message.isRead = true
        message.readAt = new Date()
      }
    })

    await chat.save()

    res.json({ chat })
  } catch (error) {
    console.error("Get chat error:", error)
    res.status(500).json({ message: "Failed to get chat", error: error.message })
  }
}

export const createChat = async (req, res) => {
  try {
    const { participantId, consultationType = "chat" } = req.body

    // Check if chat already exists
    let chat = await Chat.findOne({
      participants: { $all: [req.user._id, participantId] },
      isActive: true,
    }).populate("participants", "name avatar isOnline")

    if (chat) {
      return res.json({ chat })
    }

    // Create new chat
    chat = new Chat({
      participants: [req.user._id, participantId],
      consultationType,
    })

    await chat.save()
    await chat.populate("participants", "name avatar isOnline")

    res.status(201).json({ chat })
  } catch (error) {
    console.error("Create chat error:", error)
    res.status(500).json({ message: "Failed to create chat", error: error.message })
  }
}

export const sendMessage = async (req, res) => {
  try {
    const { chatId } = req.params
    const { content, messageType = "text" } = req.body

    const chat = await Chat.findById(chatId)
    if (!chat) {
      return res.status(404).json({ message: "Chat not found" })
    }

    // Check if user is participant
    if (!chat.participants.includes(req.user._id)) {
      return res.status(403).json({ message: "Access denied" })
    }

    const message = {
      sender: req.user._id,
      content,
      messageType,
      timestamp: new Date(),
    }

    chat.messages.push(message)
    chat.lastMessage = {
      content,
      sender: req.user._id,
      timestamp: new Date(),
    }

    await chat.save()
    await chat.populate("messages.sender", "name avatar")

    const newMessage = chat.messages[chat.messages.length - 1]

    res.status(201).json({ message: newMessage })
  } catch (error) {
    console.error("Send message error:", error)
    res.status(500).json({ message: "Failed to send message", error: error.message })
  }
}
