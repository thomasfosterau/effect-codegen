// Checks C# source files with Roslyn, the C# compiler, for the package's tests.
//
//   Checker parse <file>...    parse only: syntax errors
//   Checker library <file>...  compile as a library: every compiler error
//   Checker run <file>...      compile as a program, then run it in this process
//
// Errors go to stderr as `file(line,col): error CSxxxx: message`, and the exit
// code is 1 when there are any. A program's own output goes to stdout.
using System.Reflection;
using System.Runtime.Loader;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

if (args.Length < 2 || args[0] is not ("parse" or "library" or "run"))
{
    Console.Error.WriteLine("usage: Checker parse|library|run <file>...");
    return 2;
}

var mode = args[0];
var parseOptions = new CSharpParseOptions(LanguageVersion.Latest);
var trees = args[1..]
    .Select(path => CSharpSyntaxTree.ParseText(File.ReadAllText(path), parseOptions, path))
    .ToList();

if (mode == "parse")
{
    return Report(trees.SelectMany(tree => tree.GetDiagnostics()));
}

// The framework's own assemblies, which a program compiled here runs against.
var references = ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!)
    .Split(Path.PathSeparator)
    .Select(path => MetadataReference.CreateFromFile(path));
var options = new CSharpCompilationOptions(
    mode == "run" ? OutputKind.ConsoleApplication : OutputKind.DynamicallyLinkedLibrary,
    nullableContextOptions: NullableContextOptions.Enable,
    allowUnsafe: true);
var compilation = CSharpCompilation.Create("Checked", trees, references, options);
using var image = new MemoryStream();
var emitted = compilation.Emit(image);
var failed = Report(emitted.Diagnostics);
if (failed != 0 || mode != "run")
{
    return failed;
}

image.Position = 0;
var entryPoint = AssemblyLoadContext.Default.LoadFromStream(image).EntryPoint!;
var arguments = entryPoint.GetParameters().Length == 0 ? null : new object[] { Array.Empty<string>() };
object? returned;
try
{
    returned = entryPoint.Invoke(null, arguments);
    if (returned is Task task)
    {
        task.GetAwaiter().GetResult();
        returned = task.GetType().GetProperty("Result")?.GetValue(task);
    }
}
catch (TargetInvocationException exception) when (exception.InnerException is not null)
{
    Console.Out.Flush();
    Console.Error.WriteLine(exception.InnerException);
    return 3;
}
Console.Out.Flush();
return returned is int code ? code : 0;

static int Report(IEnumerable<Diagnostic> diagnostics)
{
    var errors = diagnostics.Where(diagnostic => diagnostic.Severity == DiagnosticSeverity.Error).ToList();
    foreach (var error in errors)
    {
        Console.Error.WriteLine(error.ToString());
    }
    return errors.Count == 0 ? 0 : 1;
}
