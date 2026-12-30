import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.spi.ToolProvider;

/// Runs a formatter's command line again and again in this one JVM, for `bench.mjs` to time.
///
///     java --class-path <jar> WarmJvm.java <tool> <argument>...
///
/// Each line on stdin starts a pass, and names the file the tool reads as its stdin.
/// After the pass, its exit code and nanoseconds are printed.
final class WarmJvm {
  public static void main(String[] args) throws IOException {
    ToolProvider tool = ToolProvider.findFirst(args[0]).orElseThrow();
    String[] arguments = Arrays.copyOfRange(args, 1, args.length);
    PrintWriter err = new PrintWriter(System.err);
    BufferedReader passes = new BufferedReader(new InputStreamReader(System.in));
    for (String input = passes.readLine(); input != null; input = passes.readLine()) {
      long start = System.nanoTime();
      int exitCode;
      // Opened and closed inside the timed part, as a process does with its streams
      try (
        InputStream in = Files.newInputStream(Path.of(input));
        PrintWriter out = new PrintWriter("/dev/null")
      ) {
        System.setIn(in);
        exitCode = tool.run(out, err, arguments);
      }
      System.out.println(exitCode + " " + (System.nanoTime() - start));
    }
  }
}
