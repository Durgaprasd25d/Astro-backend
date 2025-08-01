import mongoose from "mongoose"

const astrologerSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    specializations: [
      {
        type: String,
        enum: ["vedic", "western", "numerology", "tarot", "palmistry", "vastu", "gemology"],
      },
    ],
    experience: {
      type: Number,
      required: true,
      min: 0,
    },
    languages: [
      {
        type: String,
        required: true,
      },
    ],
    qualifications: [
      {
        degree: String,
        institution: String,
        year: Number,
      },
    ],
    bio: {
      type: String,
      maxlength: 1000,
    },
    consultationFee: {
      chat: {
        type: Number,
        default: 0,
      },
      audio: {
        type: Number,
        default: 0,
      },
      video: {
        type: Number,
        default: 0,
      },
    },
    rating: {
      average: {
        type: Number,
        default: 0,
        min: 0,
        max: 5,
      },
      count: {
        type: Number,
        default: 0,
      },
    },
    totalConsultations: {
      type: Number,
      default: 0,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isAvailable: {
      type: Boolean,
      default: false,
    },
    workingHours: {
      start: {
        type: String,
        default: "09:00",
      },
      end: {
        type: String,
        default: "21:00",
      },
    },
    documents: [
      {
        type: {
          type: String,
          enum: ["certificate", "id_proof", "experience_letter"],
        },
        url: String,
        uploadedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    verificationStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    rejectionReason: {
      type: String,
    },
  },
  {
    timestamps: true,
  },
)

export default mongoose.model("Astrologer", astrologerSchema)
