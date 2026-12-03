import {
  findAllSpecialists,
  findSpecialistById,
  updateSpecialist,
  createSpecialist
} from "../services/specialists.service.js";

const handle = (callback) => async (req, res, next) => {
  try {
    await callback(req, res, next);
  } catch (error) {
    next(error);
  }
};

// GET all specialists belonging to the current practice.
export const getSpecialists = handle(async (req, res) => {
  const specialists = await findAllSpecialists(
    req.practiceId,
    req.userSupabase
  );

  res.status(200).json(specialists);
});

// GET one specialist by database UUID.
export const getSpecialistById = handle(async (req, res) => {
  const specialist = await findSpecialistById(
    req.params.id,
    req.practiceId,
    req.userSupabase
  );

  if (!specialist) {
    return res.status(404).json({
      message: "Specialist not found."
    });
  }

  res.status(200).json(specialist);
});
// PATCH one specialist's professional profile.
export const editSpecialist = handle(async (req, res) => {
  const {
    fullName,
    specialty,
    credentials
  } = req.body;

  if (typeof fullName !== "string" || !fullName.trim()) {
    return res.status(400).json({
      message: "A valid specialist name is required."
    });
  }

  if (
    credentials !== undefined &&
    (typeof credentials !== "object" ||
      credentials === null ||
      Array.isArray(credentials))
  ) {
    return res.status(400).json({
      message: "Credentials must be a valid object."
    });
  }

  const existingSpecialist = await findSpecialistById(
    req.params.id,
    req.practiceId,
    req.userSupabase
  );

  if (!existingSpecialist) {
    return res.status(404).json({
      message: "Specialist not found."
    });
  }

  const updatedSpecialist = await updateSpecialist({
    id: req.params.id,
    practiceId: req.practiceId,
    fullName: fullName.trim(),
    specialty: typeof specialty === "string" ? specialty.trim() || null : existingSpecialist.specialty,
    credentials: credentials ?? existingSpecialist.credentials,
    userSupabase: req.userSupabase
  });

  if (!updatedSpecialist) {
    return res.status(404).json({
      message: "Specialist not found."
    });
  }

  res.status(200).json({
    message: "Specialist profile updated successfully.",
    specialist: updatedSpecialist
  });
});
// ==========================================================
// POST: REGISTER SPECIALIST
// ==========================================================

export const registerSpecialist = handle(async (req, res) => {
  const {
    title,
    fullName,
    email,
    phone,
    specialty,
    professionalCouncil,
    registrationNumber,
    qualifications,
    availabilityStatus,
    consultationType,
    bio,
    accountAccessRequested
  } = req.body;

  // Validate required fields.
  if (
    typeof fullName !== "string" ||
    !fullName.trim() ||
    typeof specialty !== "string" ||
    !specialty.trim()
  ) {
    return res.status(400).json({
      message: "Full name and medical specialty are required."
    });
  }

  // Validate text fields and their maximum lengths.
  const textFields = {
    title: [title, 20],
    email: [email, 254],
    phone: [phone, 30],
    professionalCouncil: [professionalCouncil, 120],
    registrationNumber: [registrationNumber, 60],
    qualifications: [qualifications, 1000],
    consultationType: [consultationType, 30],
    bio: [bio, 2000]
  };

  for (const [field, [value, maxLength]] of Object.entries(textFields)) {
    if (
      value !== undefined &&
      value !== null &&
      (typeof value !== "string" || value.length > maxLength)
    ) {
      return res.status(400).json({
        message: `Invalid ${field} value.`
      });
    }
  }

  const cleanEmail = typeof email === "string"
    ? email.trim().toLowerCase()
    : "";

  if (
    cleanEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
  ) {
    return res.status(400).json({
      message: "Please provide a valid email address."
    });
  }

  const allowedStatuses = [
    "On duty",
    "In theatre",
    "On leave",
    "Unavailable"
  ];

  if (
    availabilityStatus &&
    !allowedStatuses.includes(availabilityStatus)
  ) {
    return res.status(400).json({
      message: "Invalid availability status."
    });
  }

  const allowedConsultationTypes = [
    "In person",
    "Online",
    "Both"
  ];

  if (
    consultationType &&
    !allowedConsultationTypes.includes(consultationType)
  ) {
    return res.status(400).json({
      message: "Invalid consultation type."
    });
  }

  if (
    accountAccessRequested !== undefined &&
    typeof accountAccessRequested !== "boolean"
  ) {
    return res.status(400).json({
      message: "Invalid account access preference."
    });
  }

  const credentials = {
    title: typeof title === "string" ? title.trim() : null,
    email: cleanEmail || null,
    phone: typeof phone === "string" ? phone.trim() || null : null,
    professional_council:
      typeof professionalCouncil === "string"
        ? professionalCouncil.trim() || null
        : null,
    registration_number:
      typeof registrationNumber === "string"
        ? registrationNumber.trim() || null
        : null,
    qualifications:
      typeof qualifications === "string"
        ? qualifications.trim() || null
        : null,
    availability_status: availabilityStatus || "On duty",
    consultation_type: consultationType || null,
    biography: typeof bio === "string" ? bio.trim() || null : null,

    // This records a request only. It does not create an account.
    account_access_requested: accountAccessRequested === true
  };

  const specialist = await createSpecialist({
    practiceId: req.practiceId,
    fullName: fullName.trim(),
    specialty: specialty.trim(),
    credentials,
    userSupabase: req.userSupabase
  });

  res.status(201).json({
    message: "Specialist registered successfully.",
    specialist
  });
});