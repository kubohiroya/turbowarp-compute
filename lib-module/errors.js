export class ComputeError extends Error {
    constructor(code, message, place = {}) {
        super(message);
        this.code = code;
        this.place = place;
        this.name = 'ComputeError';
    }
}
