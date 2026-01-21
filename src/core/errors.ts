export class RlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RlmError";
  }
}

export class LlmError extends RlmError {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}

export class ReplError extends RlmError {
  constructor(message: string) {
    super(message);
    this.name = "ReplError";
  }
}

export class ReplTimeoutError extends ReplError {
  constructor(message: string) {
    super(message);
    this.name = "ReplTimeoutError";
  }
}

export class ReplProcessError extends ReplError {
  constructor(message: string) {
    super(message);
    this.name = "ReplProcessError";
  }
}
