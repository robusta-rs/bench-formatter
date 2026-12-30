import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.io.PrintWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.concurrent.Callable;
import java.util.spi.ToolProvider;

/// Runs a formatter's command line again and again in this one JVM, for `bench.mjs` to time.
///
///     java --class-path <jars> WarmJvm.java <class> <argument>...
///
/// Each line on stdin starts a pass, and names the file the tool reads as its stdin.
/// After the pass, its exit code and nanoseconds are printed.
final class WarmJvm {
  /// A tool's command line, which returns the exit code that its `main` ends the JVM with.
  interface CommandLine {
    int run(InputStream in, PrintWriter out, PrintWriter err, String[] args) throws Exception;
  }

  public static void main(String[] args) throws Exception {
    CommandLine tool = commandLine(Class.forName(args[0]));
    String[] arguments = Arrays.copyOfRange(args, 1, args.length);
    PrintStream results = System.out;
    PrintWriter err = new PrintWriter(System.err);
    BufferedReader passes = new BufferedReader(new InputStreamReader(System.in));
    for (String input = passes.readLine(); input != null; input = passes.readLine()) {
      long start = System.nanoTime();
      int exitCode;
      // Opened and closed inside the timed part, as a process does with its streams
      try (
        InputStream in = Files.newInputStream(Path.of(input));
        PrintStream stdout = new PrintStream("/dev/null");
        PrintWriter out = new PrintWriter(stdout)
      ) {
        System.setIn(in);
        System.setOut(stdout);
        exitCode = tool.run(in, out, err, arguments);
      }
      err.flush();
      results.println(exitCode + " " + (System.nanoTime() - start));
    }
    // palantir-java-format leaves the threads of each pass running
    System.exit(0);
  }

  private static CommandLine commandLine(Class<?> type) throws ReflectiveOperationException {
    if (ToolProvider.class.isAssignableFrom(type)) {
      ToolProvider tool = (ToolProvider) type.getConstructor().newInstance();
      return (in, out, err, args) -> tool.run(out, err, args);
    }
    if (Callable.class.isAssignableFrom(type)) {
      // A picocli command, which Prince of Space builds in this method
      var command = type.getDeclaredMethod("applicationCommandLine");
      command.setAccessible(true);
      var execute = command.getReturnType().getMethod("execute", String[].class);
      return (in, out, err, args) -> (int) execute.invoke(command.invoke(null), (Object) args);
    }
    // google-java-format and its forks
    var main = type.getConstructor(PrintWriter.class, PrintWriter.class, InputStream.class);
    var format = type.getDeclaredMethod("format", String[].class);
    format.setAccessible(true);
    return (in, out, err, args) -> (int) format.invoke(main.newInstance(out, err, in), (Object) args);
  }
}
