/** Reads a password from the terminal without showing it, or from piped input. */
export class PasswordPrompt {
  /**
   * Asks for a password. On a terminal the typed characters are not echoed;
   * from a pipe (`echo … | npm run password:set …`) the first line is read.
   */
  static async read(question: string): Promise<string> {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      let input = '';
      for await (const chunk of stdin) input += String(chunk);
      return input.split(/\r?\n/)[0] ?? '';
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    return new Promise((resolve, reject) => {
      let value = '';
      const done = (finish: () => void) => {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off('data', onData);
        stdout.write('\n');
        finish();
      };
      const onData = (chunk: string) => {
        for (const char of chunk) {
          if (char === '\r' || char === '\n') return done(() => resolve(value));
          if (char === '\u0003') return done(() => reject(new Error('Avbrutet.'))); // Ctrl-C
          if (char === '\u007f' || char === '\b')
            value = value.slice(0, -1); // Backspace
          else if (char >= ' ') value += char;
        }
      };
      stdin.on('data', onData);
    });
  }
}
