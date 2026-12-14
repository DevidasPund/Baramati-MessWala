export const successResponse = (res, message = 'Success', data = null, statusCode = 200, meta = null) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta,
  });
};

export const errorResponse = (res, message = 'An error occurred', statusCode = 500, errors = null) => {
  const payload = {
    success: false,
    message,
    errors,
  };
  if (errors && typeof errors === 'object' && !Array.isArray(errors) && errors.code) {
    payload.code = errors.code;
  }
  return res.status(statusCode).json(payload);
};
