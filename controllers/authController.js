import User from "../models/User.js"
import Astrologer from "../models/Astrologer.js"
import jwt from "jsonwebtoken"
import { v2 as cloudinary } from "cloudinary"

const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET || "your-secret-key", {
    expiresIn: "30d",
  })
}

export const register = async (req, res) => {
  try {
    const { name, email, password, role, phone, dateOfBirth, birthPlace, birthTime } = req.body

    // Check if user already exists
    const existingUser = await User.findOne({ email })
    if (existingUser) {
      return res.status(400).json({ message: "User already exists with this email" })
    }

    // Create user
    const user = new User({
      name,
      email,
      password,
      role,
      phone,
      dateOfBirth,
      birthPlace,
      birthTime,
    })

    await user.save()

    // If astrologer, create astrologer profile
    if (role === "astrologer") {
      const astrologer = new Astrologer({
        userId: user._id,
        specializations: [],
        experience: 0,
        languages: [],
        bio: "",
        consultationFee: {
          chat: 10,
          audio: 15,
          video: 20,
        },
        workingHours: {
          start: "09:00",
          end: "18:00",
        },
        isAvailable: false,
        isVerified: false,
        verificationStatus: "pending",
      })
      await astrologer.save()
    }

    const token = generateToken(user._id)

    res.status(201).json({
      message: "User registered successfully",
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        avatar: user.avatar,
        dateOfBirth: user.dateOfBirth,
        birthPlace: user.birthPlace,
        birthTime: user.birthTime,
      },
    })
  } catch (error) {
    console.error("Registration error:", error)
    res.status(500).json({ message: "Registration failed", error: error.message })
  }
}

export const login = async (req, res) => {
  try {
    const { email, password } = req.body

    // Find user
    const user = await User.findOne({ email })
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" })
    }

    // Check password
    const isPasswordValid = await user.comparePassword(password)
    if (!isPasswordValid) {
      return res.status(401).json({ message: "Invalid credentials" })
    }

    const token = generateToken(user._id)

    res.json({
      message: "Login successful",
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        avatar: user.avatar,
        dateOfBirth: user.dateOfBirth,
        birthPlace: user.birthPlace,
        birthTime: user.birthTime,
      },
    })
  } catch (error) {
    console.error("Login error:", error)
    res.status(500).json({ message: "Login failed", error: error.message })
  }
}

export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password")
    res.json({ user })
  } catch (error) {
    console.error("Get profile error:", error)
    res.status(500).json({ message: "Failed to get profile", error: error.message })
  }
}

export const updateProfile = async (req, res) => {
  try {
    const { name, phone, dateOfBirth, birthPlace, birthTime } = req.body
    let avatar = req.user.avatar

    // Handle avatar upload if file is provided
    if (req.file) {
      // Delete old avatar from Cloudinary if it exists
      if (req.user.avatar) {
        try {
          // Extract public_id from the URL
          const urlParts = req.user.avatar.split("/")
          const publicIdWithExtension = urlParts[urlParts.length - 1]
          const publicId = `astro-connect/${publicIdWithExtension.split(".")[0]}`
          await cloudinary.uploader.destroy(publicId)
          console.log("Old avatar deleted from Cloudinary")
        } catch (error) {
          console.error("Error deleting old avatar:", error)
        }
      }
      avatar = req.file.path
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        name,
        phone,
        avatar,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
        birthPlace,
        birthTime,
      },
      { new: true, runValidators: true },
    ).select("-password")

    res.json({
      message: "Profile updated successfully",
      user,
    })
  } catch (error) {
    console.error("Update profile error:", error)
    res.status(500).json({ message: "Failed to update profile", error: error.message })
  }
}
