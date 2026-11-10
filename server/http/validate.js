/**
 * Express middleware that validates req.body against a zod schema.
 * On success req.body is replaced by the parsed (and stripped) value.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const issue = result.error.issues[0];
      const where = issue?.path?.length ? `${issue.path.join('.')}: ` : '';
      return res.status(400).json({
        success: false,
        error: `Invalid request. ${where}${issue?.message || 'validation failed'}`
      });
    }
    req.body = result.data;
    next();
  };
}
