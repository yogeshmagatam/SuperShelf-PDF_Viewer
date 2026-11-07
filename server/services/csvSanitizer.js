export class CsvSanitizer {
  static FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

  static sanitizeField(rawVal) {
    if (rawVal === null || rawVal === undefined) {
      return '';
    }

    const str = String(rawVal);
    if (CsvSanitizer.FORMULA_PREFIX_REGEX.test(str)) {
      return `'${str}`;
    }
    return str;
  }

  static toCsvRow(fields) {
    return fields
      .map(field => {
        const sanitized = CsvSanitizer.sanitizeField(field);
        const escaped = sanitized.replace(/"/g, '""');
        return `"${escaped}"`;
      })
      .join(',');
  }
}

