const { body } = require('express-validator');

const emailRule = () =>
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .bail()
    .isEmail()
    .withMessage('Enter a valid email address')
    .bail()
    .isLength({ max: 254 })
    .withMessage('Email is too long')
    .toLowerCase();

const registerRules = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Name is required')
    .bail()
    .isLength({ max: 60 })
    .withMessage('Name must be at most 60 characters'),
  emailRule(),
  body('password')
    .exists({ values: 'falsy' })
    .withMessage('Password is required')
    .bail()
    .isString()
    .withMessage('Password must be text')
    .bail()
    // bcrypt only uses the first 72 bytes, so longer passwords would be silently truncated.
    .isLength({ min: 8, max: 72 })
    .withMessage('Password must be between 8 and 72 characters'),
];

const loginRules = [
  emailRule(),
  body('password')
    .exists({ values: 'falsy' })
    .withMessage('Password is required')
    .bail()
    .isString()
    .withMessage('Password must be text'),
];

module.exports = { registerRules, loginRules };
