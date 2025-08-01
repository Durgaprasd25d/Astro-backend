import { v2 as cloudinary } from "cloudinary"
import { CloudinaryStorage } from "multer-storage-cloudinary"
import multer from "multer"

// Configure Cloudinary
cloudinary.config({
  cloud_name: "djsdp7cns",
  api_key: "762634922971518",
  api_secret: "wvat-Ki2sf4pFpLbPLe2eGuxh7g",
})

// Configure Cloudinary storage
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: "astro-connect",
    allowed_formats: ["jpg", "jpeg", "png", "gif", "webp"],
    transformation: [{ width: 500, height: 500, crop: "fill", gravity: "face" }, { quality: "auto" }],
    public_id: (req, file) => {
      // Generate unique filename
      return `avatar_${req.user._id}_${Date.now()}`
    },
  },
})

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true)
    } else {
      cb(new Error("Only image files are allowed"), false)
    }
  },
})

export default upload
