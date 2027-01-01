// What media.sh, show.sh and on-read.sh do on macOS and Linux, for Windows, which has no sh. It uses
// only what comes with Windows. build.ps1 makes showcase.exe of it on this computer when it is first
// needed, with the compiler that comes with Windows too. That one knows C# 5 and no newer.
//   showcase.exe [=<path>] <command> <arguments>...   the commands of media.sh, and:
//   showcase.exe thumbs <size> <from> <to>...   several at once: a line for each, "1" if it is there now
//   showcase.exe show <file>...                 as show.sh
//   showcase.exe on-read [picture]              as on-read.sh
//   showcase.exe player <file> <from-seconds> [marker] [volume file]
// showcase.exe has no console, so that none flashes up when the views run it. showcase-cli.exe is the same
// with one, for agents: a shell waits only for such a program, and passes on what it says.
// "=" is this file's path, for the views: it ends with 9 if it wasn't made of that, or that has changed.
// Paths are printed with "/", which Windows takes as well.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Windows.Data.Pdf;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Media.Core;
using Windows.Media.Editing;
using Windows.Media.MediaProperties;
using Windows.Media.Playback;
using Windows.Media.Transcoding;
using Windows.Storage;
using Windows.Storage.Streams;
using FileAttributes = System.IO.FileAttributes;

[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.7.2")] // or it treats paths as in 2012

/// <summary>What the views show or act on: "needs: ..." names what is missing.</summary>
class Failure : Exception {
  public readonly int Code;
  public Failure(string message, int code = 1) : base(message) { Code = code; }
}

static class Showcase {
  const int Limit = 30, MostMade = 10, MaxEdge = 4096, MaxText = 65536, PageEdge = 1600, ListEdge = 160;
  static readonly string Exe = Path.Combine(Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName), "showcase.exe");
  static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);

  [MTAThread] // or the player never hears that a file is open
  static int Main(string[] args) {
    Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), Utf8) { AutoFlush = true, NewLine = "\n" });
    Console.SetError(new StreamWriter(Console.OpenStandardError(), Utf8) { AutoFlush = true, NewLine = "\n" });
    try {
      if (args.Length > 0 && args[0].StartsWith("=")) {
        if (Stale(Native(args[0].Substring(1)))) return 9;
        args = args.Skip(1).ToArray();
      }
      return Run(args.Length > 0 ? args[0] : "", args.Skip(1).ToArray());
    } catch (Failure e) {
      Console.Error.WriteLine(e.Message);
      return e.Code;
    } catch (Exception e) {
      Console.Error.WriteLine(e.Message.Trim());
      return 1;
    }
  }

  static string Arg(string[] a, int i, string other = "") { return i < a.Length && a[i] != "" ? a[i] : other; }

  static int Run(string command, string[] a) {
    switch (command) {
      case "root": Root(a[0]); break;
      case "scan": Scan(a[0], a[1] == "shallow", a[2], a.Skip(3).ToArray()); break;
      case "facts": foreach (var file in a) Print(Fact(file)); break;
      case "locate": Print(Fact(Real(a[0]))); break;
      case "folder": return a.Any(Directory.Exists) ? 0 : 1;
      case "thumb": Thumb(a[0], a[1], int.Parse(a[2])); break;
      case "thumbs":
        for (int i = 1; i + 1 < a.Length; i += 2)
          try { Thumb(a[i], a[i + 1], int.Parse(a[0])); Console.WriteLine("1"); } catch (Exception) { Console.WriteLine("0"); }
        break;
      case "stash":
        for (int i = 1; i + 1 < a.Length; i += 2) try { Stash(a[i], a[0] + "/" + a[i + 1] + "." + Type(a[i])); } catch (Exception) { } // it is gone, or in use
        break;
      case "before":
        for (int i = 1; i + 1 < a.Length; i += 2) try { Before(a[0], a[i], a[i + 1]); } catch (Exception) { } // one is gone, or in use
        break;
      case "bitmap": Bitmap(a[0], a[1], uint.Parse(a[2]), uint.Parse(a[3])); break;
      case "full": Full(a[0], a[1]); break;
      case "look": Look(a[0], a[1], int.Parse(a[2]), int.Parse(Arg(a, 3, "30"))); break;
      case "page": Page(a[0], a[1], int.Parse(a[2])); break;
      case "text": Text(a[0]); break;
      case "wave": Wave(a[0], int.Parse(a[1]), Arg(a, 2)); break;
      case "play":
        using (var p = Detached("player", a)) {
          Note(p.Id); // before anybody can ask to stop it
          if (p.HasExited) File.Delete(Path.Combine(NoteFolder(), p.Id.ToString()));
          Console.WriteLine(p.Id);
        }
        break;
      case "player": return Play(a[0], Number(Arg(a, 1, "0")), Arg(a, 2), Arg(a, 3));
      case "stop": Stop(a[0], Arg(a, 1)); break;
      case "setting":
        if (Arg(a, 1) != "") { Directory.CreateDirectory(Path.GetDirectoryName(Native(a[0]))); Write(a[0], a[1]); }
        if (File.Exists(a[0])) Console.Write(Shared(a[0]));
        break;
      case "hush": foreach (var note in Notes()) Kill(Path.GetFileName(note)); break;
      case "open": Sta(() => Open(a[0])); break;
      case "reveal": Sta(() => Reveal(a[0])); break;
      case "copy":
        var text = Regex.IsMatch(a[0], "^([A-Za-z]:/|//)") ? Native(a[0]) : a[0];
        Sta(() => System.Windows.Forms.Clipboard.SetDataObject(text, true, 10, 50));
        break;
      case "language": Console.WriteLine(Languages().FirstOrDefault() == "ja" ? "ja" : "en"); break;
      case "inbox": Inbox(a[0], Arg(a, 1)); break;
      case "sweep": Sweep(a); break;
      case "show": return Show(a);
      case "on-read": OnRead(a); break;
      default: throw new Failure("usage: showcase.exe root|scan|facts|locate|folder|thumb|thumbs|stash|before|bitmap|full|look|page|text|wave|play|stop|setting|hush|open|reveal|copy|language|inbox|sweep|show|on-read", 2);
    }
    return 0;
  }

  // ---- files

  /// <summary>Others can write to it, and even delete it, while it is read.</summary>
  static FileStream Reading(string path) { return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); }
  static long Length(string path) { using (var file = Reading(path)) return file.Length; } // not that of a link
  static byte[] Content(string path) { using (var from = Reading(path)) using (var all = new MemoryStream()) { from.CopyTo(all); return all.ToArray(); } }

  static void Print(string line) { if (line != null) Console.WriteLine(line); }
  static string Slashes(string path) { return path.Replace('\\', '/'); }
  static bool Starts(string text, string with) { return text.StartsWith(with, StringComparison.Ordinal); }
  static string Native(string path) { return Path.GetFullPath(path); }
  static double Number(string text) { return double.Parse(text, System.Globalization.CultureInfo.InvariantCulture); }
  static string Plain(double n) { return n.ToString("0.######", System.Globalization.CultureInfo.InvariantCulture); }
  static string Type(string path) { return Path.GetExtension(path).TrimStart('.').ToLowerInvariant(); }
  static long Seconds(DateTime utc) { return (long)Math.Floor((utc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds); }

  /// <summary>build.ps1 notes which source it used: the path, size and time.</summary>
  static bool Stale(string path) {
    try {
      var from = File.ReadAllText(Path.ChangeExtension(Exe, ".from")).Trim().Split('|');
      var source = new FileInfo(path);
      return !path.Equals(from[0], StringComparison.OrdinalIgnoreCase) || (source.Length.ToString() != from[1] || source.LastWriteTimeUtc.Ticks.ToString() != from[2]);
    } catch (IOException) { return true; } catch (IndexOutOfRangeException) { return true; }
  }

  /// <summary>Whether it leads to another place. OneDrive marks its files and folders in the same way, but with another tag.</summary>
  static bool Link(FileSystemInfo entry) {
    if ((entry.Attributes & FileAttributes.ReparsePoint) == 0) return false;
    Found found;
    var search = FindFirstFile(entry.FullName, out found);
    if (search == new IntPtr(-1)) return true;
    FindClose(search);
    return (found.Tag & 0x20000000) != 0;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode, Pack = 4)]
  struct Found {
    public uint Attributes;
    public long Created, Read, Written;
    public uint SizeHigh, SizeLow, Tag, Reserved;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string Short;
  }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr FindFirstFile(string name, out Found found);
  [DllImport("kernel32.dll")]
  static extern bool FindClose(IntPtr search);

  // Of a link the file behind it counts: its own size and time say nothing.
  static string Fact(string path) {
    try {
      var file = new FileInfo(Native(path));
      long size = file.Length;
      var time = file.LastWriteTimeUtc;
      if (Link(file))
        using (var real = Reading(file.FullName)) {
          size = real.Length;
          System.Runtime.InteropServices.ComTypes.FILETIME created, read, written;
          if (GetFileTime(real.SafeFileHandle, out created, out read, out written)) time = DateTime.FromFileTimeUtc(((long)written.dwHighDateTime << 32) | (uint)written.dwLowDateTime);
        }
      return Seconds(time) + "\t" + size + "\t" + Slashes(file.FullName);
    } catch (Exception) { return null; } // it is gone
  }
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool GetFileTime(SafeHandle file, out System.Runtime.InteropServices.ComTypes.FILETIME created, out System.Runtime.InteropServices.ComTypes.FILETIME read, out System.Runtime.InteropServices.ComTypes.FILETIME written);

  /// <summary>As the list has it: the real path of the folder, in the case it was given on the disk.</summary>
  static string Real(string path) {
    var full = Native(path);
    var dir = Path.GetDirectoryName(full);
    return dir == null ? full : Path.Combine(RealFolder(dir), Path.GetFileName(full));
  }
  static string RealFolder(string dir) {
    dir = Native(dir);
    using (var handle = CreateFile(dir, 0, FileShare.ReadWrite | FileShare.Delete, IntPtr.Zero, FileMode.Open, 0x02000000, IntPtr.Zero)) {
      var name = new StringBuilder(32768);
      if (handle.IsInvalid || GetFinalPathNameByHandle(handle, name, name.Capacity, 0) == 0) return dir;
      var real = name.ToString();
      if (Starts(real, @"\\?\UNC\")) {
        // A drive letter for a share stays: that is how the person knows it.
        return Starts(dir, @"\\") ? @"\\" + real.Substring(8) : dir;
      }
      return Starts(real, @"\\?\") ? real.Substring(4) : real;
    }
  }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, FileShare share, IntPtr security, FileMode mode, uint flags, IntPtr template);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int GetFinalPathNameByHandle(SafeHandle file, StringBuilder name, int length, int flags);

  static bool Within(string path, string folder) {
    return (path.TrimEnd('\\') + "\\").StartsWith(folder.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
  }

  static void Root(string given) {
    if (!Directory.Exists(given)) throw new Failure("no such folder: " + given);
    var dir = RealFolder(given);
    for (var top = new DirectoryInfo(dir); top != null; top = top.Parent) {
      var git = Path.Combine(top.FullName, ".git");
      if (Directory.Exists(git) || File.Exists(git)) { dir = top.FullName; break; }
    }
    // Never walk a whole home folder or disk.
    Func<Environment.SpecialFolder, string> special = Environment.GetFolderPath;
    var home = RealFolder(Environment.GetEnvironmentVariable("USERPROFILE") ?? special(Environment.SpecialFolder.UserProfile));
    bool big = Path.GetPathRoot(dir).TrimEnd('\\') == dir.TrimEnd('\\') || Within(home, dir) || Within(dir, special(Environment.SpecialFolder.Windows)) ||
      dir.Equals(special(Environment.SpecialFolder.ProgramFiles), StringComparison.OrdinalIgnoreCase) || dir.Equals(special(Environment.SpecialFolder.ProgramFilesX86), StringComparison.OrdinalIgnoreCase);
    Console.WriteLine(Slashes(dir));
    Console.WriteLine(big ? "shallow" : "deep");
  }

  // As in media.sh and common.js.
  static readonly HashSet<string> Skipped = new HashSet<string>(new[] { "node_modules", ".git", ".venv", "venv", "site-packages", "__MACOSX", "Pods", "DerivedData", ".gradle", ".next", ".cache", "$RECYCLE.BIN", "System Volume Information" }, StringComparer.OrdinalIgnoreCase);

  /// <summary>Git's folder for a project, and the one that all its worktrees share: in each, .git is a file that leads there.</summary>
  static string[] GitOf(string root) {
    var own = Path.Combine(root, ".git");
    if (File.Exists(own)) own = PathIn(own, root);
    var common = Path.Combine(own, "commondir");
    return new[] { RealFolder(own), RealFolder(File.Exists(common) ? PathIn(common, own) : own) };
  }
  static string PathIn(string file, string from) {
    var path = File.ReadAllText(file).Trim();
    return Path.Combine(from, Starts(path, "gitdir: ") ? path.Substring(8) : path);
  }
  /// <summary>Whether a Git folder belongs to no files of its own: it is there for worktrees only.</summary>
  static bool Bare(string git) {
    return !File.Exists(Path.Combine(git, "index")) ||
      new[] { "config", "config.worktree" }.Select(name => Path.Combine(git, name)).Where(File.Exists).SelectMany(File.ReadAllLines).Any(line => line.Replace(" ", "").Trim() == "bare=true");
  }
  /// <summary>Where tools hide worktrees, with the folder of one: \.claude\worktrees\name\</summary>
  static readonly Regex Hidden = new Regex(@"\\\.(.*\\)?worktrees\\[^\\]+\\");
  /// <summary>What Git says about a folder, if only until something was missing, or null. This runs nothing that the project's settings name, and fetches nothing.</summary>
  static string Git(string dir, IEnumerable<string> arguments) {
    // Windows would look for it in the folder that this runs in first.
    var program = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').Select(at => at.Trim(' ', '"')).Where(at => at.Contains(@":\")).Select(at => Path.Combine(at, "git.exe")).FirstOrDefault(File.Exists);
    if (program == null) return null;
    var start = new ProcessStartInfo(program, Line(new[] { "-C", dir, "--icase-pathspecs", "-c", "core.fsmonitor=false", "-c", "log.showSignature=false", "-c", "log.showRoot=true" }.Concat(arguments))) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Utf8 };
    foreach (var name in new[] { "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE" }) start.EnvironmentVariables.Remove(name);
    start.EnvironmentVariables["GIT_ALLOW_PROTOCOL"] = "none";
    using (var p = Process.Start(start)) {
      p.ErrorDataReceived += delegate { };
      p.BeginErrorReadLine();
      var output = p.StandardOutput.ReadToEnd();
      p.WaitForExit();
      return p.ExitCode == 0 || output != "" ? output : null;
    }
  }
  /// <summary>What is added there and not in a commit. Before the first commit, that is all.</summary>
  static string[] Added(string dir, string commit) {
    return (Git(dir, new[] { "diff-index", "--cached", "--name-only", "-z", commit }) ?? Git(dir, new[] { "ls-files", "-z" }) ?? "").Split('\0');
  }
  /// <summary>A worktree: the folder of its project, and what Git put there, each with its time and size. Without Git, all that is there until some time counts. Busy is since when Git is writing there.</summary>
  class Tree {
    public string Home;
    public long Until, Busy = long.MaxValue;
    public readonly Dictionary<string, string> Has = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    public bool Put(string place, long time, long size) { string has; return time <= Until || Has.TryGetValue(place, out has) && has == time + "\t" + size; }
  }
  /// <summary>Another worktree of the project, or one of a project in it. Null for any other folder. Any worktree counts where tools hide them.</summary>
  static Tree Worktree(string dir, string root, string project, string[] types) {
    Tree tree = null;
    try {
      var file = Path.Combine(dir, ".git");
      if (!File.Exists(file)) return null;
      var git = GitOf(dir);
      if (!Regex.IsMatch(git[0], @"\\worktrees\\[^\\]+$") || Directory.Exists(git[0]) && !File.Exists(Path.Combine(git[0], "commondir"))) return null; // a submodule has one too
      var home = git[1].Equals(project, StringComparison.OrdinalIgnoreCase) ? root : Within(git[1], root) && !Bare(git[1]) ? Path.GetDirectoryName(git[1]) : null;
      if (home == null && !Hidden.IsMatch(dir.Substring(root.TrimEnd('\\').Length) + "\\")) return null;
      tree = new Tree { Home = (home ?? root).TrimEnd('\\'), Until = Seconds(File.GetLastWriteTimeUtc(file)) + 10 };
      // As in media.sh: a lock that is older than ten minutes was left behind, without a log Git doesn't know what was committed
      // there, and what a merge or pick that isn't done brought in is the same as in the other commit.
      var busy = new FileInfo(Path.Combine(git[0], "index.lock"));
      if (busy.Exists && DateTime.UtcNow - busy.LastWriteTimeUtc < TimeSpan.FromMinutes(10)) tree.Busy = Seconds(busy.LastWriteTimeUtc);
      var log = new FileInfo(Path.Combine(git[0], @"logs\HEAD"));
      if (!(log.Exists && log.Length > 0) && !Directory.Exists(Path.Combine(git[0], "reftable"))) return tree;
      var other = new[] { "MERGE_HEAD", "CHERRY_PICK_HEAD" }.FirstOrDefault(name => File.Exists(Path.Combine(git[0], name)));
      string has = null, committed = null;
      string[] added = null, there = null;
      Parallel.Invoke(
        () => has = Git(dir, new[] { "ls-files", "-z", "--debug", "--" }.Concat(types.Select(type => "*." + type))),
        () => committed = Git(dir, new[] { "log", "-g", "-E", @"--grep-reflog=^commit( \((initial|amend|merge)\))?:", "--format=", "--name-only", "--no-renames", "-z", "-c", "HEAD" }),
        () => added = Added(dir, "HEAD"),
        () => there = other == null ? null : Added(dir, other));
      if (has == null) return tree;
      foreach (Match m in Regex.Matches(has, @"([^\0\n]+)\0[^\0]*?  mtime: (\d+)[^\0]*?  size: (\d+)")) tree.Has[m.Groups[1].Value] = m.Groups[2].Value + "\t" + m.Groups[3].Value;
      foreach (var name in (committed ?? "").Split('\0').Concat(there == null ? added : added.Intersect(there))) tree.Has.Remove(name);
      tree.Until = 0;
    } catch (Exception) { } // not as Git writes it, or it can't be asked
    return tree;
  }

  /// <summary>A folder to look into, the worktree or project that it is in, and what is known of that if it is a worktree.</summary>
  class Folder { public DirectoryInfo Dir; public int Depth; public string In; public Tree Tree; }
  /// <summary>Twin is the same place in the project, for a file in a worktree or another copy.</summary>
  class Listed { public string Line, File, Twin; public long Time, Size; public int Kind; }

  static void Scan(string root, bool shallow, string skip, string[] kinds) {
    var kind = new Dictionary<string, int>();
    for (int k = 0; k < kinds.Length; k++) foreach (var type in kinds[k].Split(',')) kind[type] = k;
    var types = kind.Keys.ToArray();
    var found = new List<Listed>();
    var ours = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase); // the sizes of the project's own files
    var theirs = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase); // those of worktrees that were listed, by their twin and size
    skip = Native(skip);
    var start = new DirectoryInfo(Native(root));
    foreach (var _ in start.EnumerateFileSystemInfos()) break; // says why, if it may not look
    string project = null;
    bool holds = false; // there to hold worktrees: they are like any other folder then
    bool early = false; // something was left out that Git may just be writing
    try { var git = GitOf(start.FullName); project = git[1]; holds = git[0] == git[1] && Directory.Exists(git[0]) && Bare(git[0]); } catch (Exception) { } // not as Git writes it
    var folders = new Stack<Folder>();
    folders.Push(new Folder { Dir = start, Depth = 1, In = start.FullName });
    while (folders.Count > 0) {
      var at = folders.Pop();
      try {
        foreach (var entry in at.Dir.EnumerateFileSystemInfos()) {
          var dir = entry as DirectoryInfo;
          if (dir != null) {
            if (shallow || at.Depth >= 8 && (at.Depth >= 10 || !Regex.IsMatch(dir.FullName.Substring(start.FullName.Length), @"worktrees\\")) || Skipped.Contains(dir.Name) || dir.Name == "intermediates" && at.Dir.Name == "build" || Within(dir.FullName, skip) || Link(dir)) continue;
            var tree = holds ? null : Worktree(dir.FullName, start.FullName, project, types);
            folders.Push(new Folder { Dir = dir, Depth = at.Depth + 1, In = tree == null ? at.In : dir.FullName, Tree = tree ?? at.Tree });
            continue;
          }
          var type = Type(entry.Name);
          if (!kind.ContainsKey(type) || Starts(entry.Name, "._") || Starts(entry.Name, "~$")) continue;
          var line = Link(entry) ? Fact(entry.FullName) : Seconds(entry.LastWriteTimeUtc) + "\t" + ((FileInfo)entry).Length + "\t" + Slashes(entry.FullName);
          if (line == null) continue;
          var facts = line.Split('\t');
          if (facts[1] == "0") continue;
          var file = new Listed { Line = line, File = entry.FullName, Time = long.Parse(facts[0]), Size = long.Parse(facts[1]), Kind = kind[type] };
          string home = at.In.TrimEnd('\\'), place = file.File.Substring(home.Length);
          if (at.Tree != null && at.Tree.Put(Slashes(place.Substring(1)), file.Time, file.Size)) continue;
          if (at.Tree != null && file.Time >= at.Tree.Busy) { early = true; continue; }
          // Where tools hide them there are also clones, and what is left of a worktree. Git isn't asked about those.
          var copy = holds ? Match.Empty : Hidden.Match(place);
          if (copy.Success) file.Twin = home + place.Remove(copy.Index, copy.Length - 1);
          else if (at.Tree == null) ours[file.File] = file.Size;
          else file.Twin = at.Tree.Home + place;
          found.Add(file);
        }
      } catch (UnauthorizedAccessException) { } catch (IOException) { } catch (SecurityException) { } // the rest still counts
    }
    int[] seen = new int[kinds.Length], more = new int[kinds.Length], alike = new int[kinds.Length];
    foreach (var file in found.OrderByDescending(f => f.Time)) {
      int k = file.Kind;
      if (file.Twin == null) { if (seen[k]++ < Limit) Console.WriteLine(file.Line); continue; }
      // Worktrees are whole copies of the project, and only what was made there is listed: see media.sh.
      if (seen[k] >= Limit || more[k] >= MostMade) continue;
      var key = file.Twin + "/" + file.Size;
      var others = new List<string>();
      if (ours.ContainsKey(file.Twin) && ours[file.Twin] == file.Size) others.Add(file.Twin);
      if (theirs.ContainsKey(key)) others.Add(theirs[key]);
      if (others.Any(other => file.Size > 100000000 || alike[k] >= 5 || Twins(other, file.File) && ++alike[k] > 0)) continue;
      more[k]++;
      theirs[key] = file.File;
      Console.WriteLine(file.Line);
    }
    if (early) Console.WriteLine("busy");
  }

  /// <summary>For the list: whether two files are the same, without having OneDrive download them.</summary>
  static bool Twins(string a, string b) {
    try { OnDisk(a); OnDisk(b); return Same(a, b); } catch (Exception) { return false; }
  }

  static void Inbox(string box, string pane) {
    if (pane != "" && (!File.Exists(box + ".pane") || File.ReadAllText(box + ".pane") != pane)) File.WriteAllText(box + ".pane", pane, Utf8);
    if (!File.Exists(box)) return;
    Console.WriteLine(Seconds(File.GetLastWriteTimeUtc(box)));
    Console.Write(File.ReadAllText(box));
  }

  static void Sweep(string[] dirs) {
    foreach (var dir in dirs) {
      Directory.CreateDirectory(dir);
      foreach (var file in new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories))
        if (file.LastWriteTimeUtc < DateTime.UtcNow.AddDays(-2)) try { file.Delete(); } catch (Exception) { } // in use
    }
  }

  /// <summary>For the clipboard and Explorer, which want a thread of this kind.</summary>
  static void Sta(Action run) {
    Exception failed = null;
    var thread = new Thread(() => { try { run(); } catch (Exception e) { failed = e; } });
    thread.SetApartmentState(ApartmentState.STA);
    thread.Start();
    thread.Join();
    if (failed != null) throw failed;
  }

  static IEnumerable<string> Languages() {
    var list = Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Control Panel\International\User Profile", "Languages", null) as string[];
    return (list ?? new[] { System.Globalization.CultureInfo.CurrentUICulture.Name }).Select(l => l.Split('-')[0].ToLowerInvariant());
  }

  // ---- what WinRT needs. Its usual helpers for C# want a file that only developers have.

  static void Wait(IAsyncInfo task, int seconds = 30) {
    var clock = Stopwatch.StartNew();
    while (task.Status == AsyncStatus.Started) {
      if (clock.Elapsed.TotalSeconds > seconds) { task.Cancel(); throw new Failure("took too long"); }
      Thread.Sleep(1);
    }
    if (task.Status != AsyncStatus.Completed) throw task.ErrorCode ?? new Failure("cancelled");
  }
  static T Get<T>(IAsyncOperation<T> task, int seconds = 30) { Wait(task, seconds); return task.GetResults(); }

  static string temporary;
  static string Temporary() {
    if (temporary == null) {
      temporary = Path.Combine(Path.GetTempPath(), "showcase-" + Guid.NewGuid().ToString("N"));
      Directory.CreateDirectory(temporary);
      AppDomain.CurrentDomain.ProcessExit += delegate { try { Directory.Delete(temporary, true); } catch (Exception) { } };
    }
    return temporary;
  }
  static StorageFile Stored(string path) {
    if (!File.Exists(path)) throw new Failure("no such file: " + path);
    try { return Get(StorageFile.GetFileFromPathAsync(Native(path))); }
    catch (Failure) { throw; }
    catch (Exception) { // some places are closed to it, such as those of WSL
      var copy = Path.Combine(Temporary(), "file" + Path.GetExtension(path));
      File.Copy(path, copy, true);
      return Get(StorageFile.GetFileFromPathAsync(copy));
    }
  }
  /// <summary>For pictures and PDFs, which may be made again right now. A StorageFile keeps others from writing to it meanwhile.</summary>
  static IRandomAccessStream Opened(string path) {
    if (!File.Exists(path)) throw new Failure("no such file: " + path);
    if (Length(path) > 200000000) return Get(Stored(path).OpenReadAsync()); // too much to hold
    var stream = new InMemoryRandomAccessStream();
    using (var writer = new DataWriter(stream.GetOutputStreamAt(0))) {
      writer.WriteBytes(Content(path));
      Get(writer.StoreAsync());
      writer.DetachStream();
    }
    return stream;
  }
  static byte[] Bytes(IRandomAccessStream stream) {
    using (var reader = new DataReader(stream.GetInputStreamAt(0))) {
      Get(reader.LoadAsync((uint)stream.Size));
      var bytes = new byte[stream.Size];
      reader.ReadBytes(bytes);
      return bytes;
    }
  }

  /// <summary>It takes its place only when it is finished: what is there is never drawn again.</summary>
  static void Place(string to, Action<string> make) {
    Directory.CreateDirectory(Path.GetDirectoryName(Native(to)));
    var part = Native(to) + "." + Process.GetCurrentProcess().Id;
    try {
      make(part);
      File.SetAttributes(part, FileAttributes.Normal); // a copy of a read-only file
      File.SetLastWriteTimeUtc(part, DateTime.UtcNow);
      for (int tries = 0; ; tries++) {
        if (MoveFileEx(part, Native(to), 1)) return; // in one step: others may look for it right now
        if (tries > 20) throw new Win32Exception();
        Thread.Sleep(25); // another call reads it, or puts the same there
      }
    } finally { File.Delete(part); }
  }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool MoveFileEx(string from, string to, int replace);
  static bool Ready(string file) {
    if (!File.Exists(file) || new FileInfo(file).Length == 0) return false;
    try { File.SetLastWriteTimeUtc(file, DateTime.UtcNow); } catch (Exception) { } // in use
    return true;
  }

  // ---- pictures

  static T Picture<T>(IRandomAccessStream stream, string type, Func<BitmapDecoder, T> use) {
    try { return use(Get(BitmapDecoder.CreateAsync(stream))); }
    catch (Failure) { throw; }
    catch (Exception e) {
      const int noCodec = unchecked((int)0x88982f8b), noCodecEither = unchecked((int)0x88982f50), noVideoCodec = unchecked((int)0xc00d5212);
      if (e.HResult == noCodec || e.HResult == noCodecEither || e.HResult == noVideoCodec) {
        if (type == "heic") throw new Failure("needs: HEVC Video Extensions", 3);
        if (type == "avif") throw new Failure("needs: AV1 Video Extension", 3);
        if (type == "webp") throw new Failure("needs: Webp Image Extensions", 3);
      }
      throw new Failure("not a readable image");
    }
  }
  static T Picture<T>(string path, Func<BitmapDecoder, T> use) {
    using (var stream = Opened(path)) return Picture(stream, Type(path), use);
  }

  // The size a picture has when it is the right way up. Photos are often stored lying on their side.
  struct Size { public uint W, H; public Size(uint w, uint h) { W = w; H = h; } public override string ToString() { return W + " " + H; } }
  static Size Fit(uint w, uint h, int edge) {
    double scale = Math.Min(1, (double)edge / Math.Max(w, h));
    return new Size((uint)Math.Max(1, Math.Round(w * scale)), (uint)Math.Max(1, Math.Round(h * scale)));
  }
  static byte[] Pixels(BitmapDecoder from, Size size, BitmapAlphaMode alpha) {
    bool lying = from.OrientedPixelWidth != from.PixelWidth;
    var transform = new BitmapTransform { ScaledWidth = lying ? size.H : size.W, ScaledHeight = lying ? size.W : size.H, InterpolationMode = BitmapInterpolationMode.Fant };
    return Get(from.GetPixelDataAsync(BitmapPixelFormat.Bgra8, alpha, transform, ExifOrientationMode.RespectExifOrientation, ColorManagementMode.ColorManageToSRgb)).DetachPixelData();
  }
  static Size Png(BitmapDecoder from, string to, int edge) {
    var size = Fit(from.OrientedPixelWidth, from.OrientedPixelHeight, edge);
    var pixels = Pixels(from, size, BitmapAlphaMode.Straight);
    using (var stream = new InMemoryRandomAccessStream()) {
      var encoder = Get(BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, stream));
      encoder.SetPixelData(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Straight, size.W, size.H, 96, 96, pixels);
      Wait(encoder.FlushAsync());
      File.WriteAllBytes(to, Bytes(stream));
    }
    return size;
  }
  static Size PngSize(string file) {
    var b = new byte[24];
    using (var s = Reading(file)) s.Read(b, 0, 24);
    return new Size((uint)(b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]), (uint)(b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]));
  }

  /// <summary>For the list, which shouldn't make OneDrive download everything.</summary>
  static void OnDisk(string file) {
    const int recallOnOpen = 0x40000, recallOnRead = 0x400000;
    if (((int)File.GetAttributes(file) & (recallOnOpen | recallOnRead)) != 0) throw new Failure("not on this computer");
  }

  static void Thumb(string from, string to, int edge) {
    if (Ready(to)) return;
    OnDisk(from);
    Place(to, part => Picture(from, d => Png(d, part, edge)));
  }

  /// <summary>When a file was changed and how long it is, as its key ends: 1700000000-1234.</summary>
  static string Stamp(string file) { return string.Join("-", (Fact(file) ?? "\t").Split('\t').Take(2)); }
  /// <summary>There is none if the file is written meanwhile: it has to be this stamp still, if there is one, or a mix of the old and the new would stay as a version.</summary>
  static void Keep(string from, string to, string stamp) {
    Place(to, part => {
      using (var a = Reading(from)) using (var b = File.Create(part)) a.CopyTo(b);
      if (stamp != null && Stamp(from) != stamp) throw new Failure("changed while it was read");
    });
  }

  /// <summary>An agent may be writing it right now, or the copy is in use: then it is tried again. If that goes on, it is
  /// shown as it happens to be, but not under a name that counts as a version. One that is empty is only begun.</summary>
  static void Full(string from, string to) {
    foreach (var wait in new[] { 100, 300, 1000, 0, -1 }) {
      var now = wait >= 0 ? Stamp(from) : null;
      try { Console.WriteLine(Full(from, wait >= 0 ? to : to + ".now", now)); return; }
      catch (Exception e) { if (wait < 0 || (!now.EndsWith("-0") && Stamp(from) == now && !(e is IOException || e is UnauthorizedAccessException || e is Win32Exception))) throw; }
      Thread.Sleep(wait);
    }
  }
  static string Full(string from, string to, string now) {
    var type = Type(from);
    bool native = new[] { "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg" }.Contains(type);
    // A copy that was made for this name stays as it is: the file may have changed since, and gets another name then.
    string copy = to + "." + type;
    // Only if it was written twice in one second, and as long, the name is the same.
    bool made = native && Ready(copy);
    if (made) {
      if (to.EndsWith("-" + now) && !Same(Native(from), Native(copy))) made = false; else from = copy;
    } else if (now != null) { // it may have changed since it was listed
      to = Regex.Replace(to, "(?<=[/\\\\][0-9a-z]+-)[0-9]+-[0-9]+$", now);
      copy = to + "." + type;
    }
    if (type == "svg") {
      if (!made) Keep(from, copy, now);
      return Path.GetFileName(to) + ".svg 0 0";
    }
    bool turned = false;
    var size = Picture(from, d => {
      if (type == "jpg" || type == "jpeg") turned = Turned(d);
      return new Size(d.OrientedPixelWidth, d.OrientedPixelHeight);
    });
    if (native && !turned && Math.Max(size.W, size.H) <= MaxEdge) {
      if (!made) Keep(from, copy, now);
      return Path.GetFileName(copy) + " " + size;
    }
    string drawn = to + (type == "png" ? ".s.png" : ".png"); // beside a copy as it is
    Place(drawn, part => {
      Picture(from, d => Png(d, part, MaxEdge));
      if (!made && now != null && Stamp(from) != now) throw new Failure("changed while it was read");
    });
    return Path.GetFileName(drawn) + " " + size;
  }
  /// <summary>A copy to compare with, once the file has changed.</summary>
  static void Stash(string from, string to) {
    if (File.Exists(to)) return;
    OnDisk(from);
    if (Length(from) > 10000000) return;
    Keep(from, to, Path.GetFileNameWithoutExtension(to).Split(new[] { '-' }, 2)[1]);
    var cache = Path.GetDirectoryName(Native(to));
    var all = Copies(cache, Path.GetFileName(to), Type(to));
    // First those go that aren't versions of their own.
    var some = all.Where((f, i) => i + 1 < all.Length && !Real(f, all[i + 1])).Concat(all).Where(f => f.Name != Path.GetFileName(to)).Distinct().Take(Math.Max(0, all.Length - 12)).ToArray();
    foreach (var old in some)
      foreach (var file in new[] { old.Name, Path.ChangeExtension(old.Name, ".thumb.png"), Path.ChangeExtension(old.Name, ".s.png") }) // not what is shown of an earlier one
        try { File.Delete(Path.Combine(cache, file)); } catch (Exception) { } // in use
  }
  /// <summary>Not one that was only half written, or only saved again.</summary>
  static bool Real(FileInfo copy, FileInfo next) {
    return Time(next.Name) - Time(copy.Name) >= 2 && !Same(copy.FullName, next.FullName);
  }
  static bool Same(string a, string b) {
    using (var one = new BinaryReader(Reading(a))) using (var two = new BinaryReader(Reading(b))) {
      if (one.BaseStream.Length != two.BaseStream.Length) return false;
      for (;;) {
        byte[] x = one.ReadBytes(1 << 16), y = two.ReadBytes(1 << 16);
        if (x.Length != y.Length) return false;
        for (int i = 0; i < x.Length; i++) if (x[i] != y[i]) return false;
        if (x.Length == 0) return true;
      }
    }
  }
  /// <summary>The copies of one picture, oldest first. A key is name-time-size.</summary>
  static FileInfo[] Copies(string cache, string key, string type) {
    return new DirectoryInfo(cache).GetFiles(key.Split('-')[0] + "-*." + type).Where(f => Regex.IsMatch(f.Name, "^[0-9a-z]+-[0-9]+-[0-9]+\\." + type + "$"))
      .OrderBy(f => Time(f.Name)).ThenBy(f => f.Name, StringComparer.Ordinal).ToArray();
  }
  static long Time(string key) { return long.Parse(key.Split('-')[1]); }
  /// <summary>Earlier copies of the same picture, oldest first, without the file as it is now. That one may have no copy yet.</summary>
  static void Before(string cache, string key, string type) {
    if (!Directory.Exists(cache)) return;
    var all = Copies(cache, key, type).Where(f => Time(f.Name) <= Time(key)).ToArray();
    var found = all.Where((f, i) => i + 1 < all.Length ? Real(f, all[i + 1]) : f.Name != key + "." + type && Time(key) - Time(f.Name) >= 2).ToArray();
    foreach (var copy in found.Skip(found.Length - 10)) Print(Time(copy.Name) + "\t" + copy.Name);
  }
  static bool Turned(BitmapDecoder picture) {
    try {
      var note = Get(picture.BitmapProperties.GetPropertiesAsync(new[] { "System.Photo.Orientation" }));
      return note.ContainsKey("System.Photo.Orientation") && Convert.ToInt32(note["System.Photo.Orientation"].Value) > 1;
    } catch (Exception) { return picture.OrientedPixelWidth != picture.PixelWidth; }
  }

  /// <summary>24 bits and no compression, which is easy to read, of exactly this size.</summary>
  static void Bitmap(string from, string to, uint w, uint h) {
    var pixels = Picture(from, d => Pixels(d, new Size(w, h), BitmapAlphaMode.Premultiplied));
    int row = (int)(w * 3 + 3) / 4 * 4, size = 54 + row * (int)h;
    var b = new byte[size];
    b[0] = (byte)'B'; b[1] = (byte)'M';
    Action<int, int> put = (at, n) => BitConverter.GetBytes(n).CopyTo(b, at);
    put(2, size); put(10, 54); put(14, 40); put(18, (int)w); put(22, (int)h); put(26, 1 | 24 << 16); put(34, size - 54);
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
      int p = (int)((y * w + x) * 4), q = 54 + (int)(h - 1 - y) * row + x * 3;
      for (int c = 0; c < 3; c++) b[q + c] = (byte)Math.Min(255, pixels[p + c] + 255 - pixels[p + 3]); // on white
    }
    Place(to, part => File.WriteAllBytes(part, b));
  }

  // ---- videos and documents

  static PdfDocument Pdf(string path) {
    try { return Get(PdfDocument.LoadFromStreamAsync(Opened(path))); }
    catch (Failure) { throw; }
    catch (Exception) { throw new Failure("cannot read this PDF"); }
  }
  static Size Page(PdfDocument pdf, uint n, string to, int edge) {
    using (var page = pdf.GetPage(n - 1)) using (var stream = new InMemoryRandomAccessStream()) {
      double w = page.Size.Width, h = page.Size.Height, scale = edge / Math.Max(w, h);
      var size = new Size((uint)Math.Max(1, Math.Round(w * scale)), (uint)Math.Max(1, Math.Round(h * scale)));
      Wait(page.RenderToStreamAsync(stream, new PdfPageRenderOptions { DestinationWidth = size.W, DestinationHeight = size.H }));
      Place(to, part => File.WriteAllBytes(part, Bytes(stream)));
      return PngSize(to);
    }
  }
  static void Page(string from, string to, int n) {
    var pdf = Pdf(from);
    n = Math.Max(1, Math.Min(n, (int)pdf.PageCount));
    Console.WriteLine(Page(pdf, (uint)n, to, PageEdge) + " " + n + " " + pdf.PageCount);
  }

  static MediaClip Clip(string path) {
    try { return Get(MediaClip.CreateFromFileAsync(Stored(path))); }
    catch (Failure) { throw; }
    catch (Exception e) {
      if (e is TypeLoadException || e.HResult == unchecked((int)0x80040154)) throw new Failure("needs: Media Feature Pack", 3); // editions "N"
      throw new Failure("can't draw this");
    }
  }

  static void Look(string from, string to, int edge, int seconds) {
    if (edge <= ListEdge) OnDisk(from);
    var type = Type(from);
    bool video = new[] { "mp4", "mov", "m4v", "webm" }.Contains(type);
    var clip = video ? Clip(from) : null;
    if (!Ready(to)) {
      if (video) {
        // A little later than the start, as the very first frame is often black.
        var own = clip.GetVideoEncodingProperties();
        var size = Fit(own.Width, own.Height, edge);
        var film = new MediaComposition();
        film.Clips.Add(clip);
        var at = TimeSpan.FromSeconds(Math.Min(1, clip.OriginalDuration.TotalSeconds / 2));
        using (var frame = Get(film.GetThumbnailAsync(at, (int)size.W, (int)size.H, VideoFramePrecision.NearestFrame), seconds))
          Place(to, part => Picture(frame, "", d => Png(d, part, edge)));
      } else if (type == "pdf") {
        Page(Pdf(from), 1, to, edge);
      } else if (new[] { "docx", "xlsx", "pptx", "rtf" }.Contains(type)) {
        Page(Pdf(Office(from, type, seconds)), 1, to, edge);
      } else {
        throw new Failure("can't draw this");
      }
    }
    var line = PngSize(to).ToString();
    if (video) {
      var own = clip.GetVideoEncodingProperties();
      line += " " + Plain(clip.OriginalDuration.TotalSeconds) + " " + own.Width + " " + own.Height;
    }
    Console.WriteLine(line);
  }

  static string Office(string from, string type, int seconds) {
    var start = new byte[4];
    using (var s = Reading(from)) s.Read(start, 0, 4);
    if (Encoding.ASCII.GetString(start) != (type == "rtf" ? "{\\rt" : "PK\x03\x04")) throw new Failure("can't draw this"); // damaged or half written
    var office = new[] { "ProgramW6432", "ProgramFiles", "ProgramFiles(x86)" }.Select(Environment.GetEnvironmentVariable).Where(d => d != null)
      .Select(d => Path.Combine(d, @"LibreOffice\program\soffice.exe")).FirstOrDefault(File.Exists);
    if (office == null) throw new Failure("needs: LibreOffice", 3);
    // A profile of its own: LibreOffice may be open, and two can't share one. It also keeps it off the
    // network, where it would fetch pictures that a document only links to.
    var profile = Path.Combine(Temporary(), "profile", "user");
    Directory.CreateDirectory(profile);
    File.Copy(Path.Combine(Path.GetDirectoryName(Source()), @"..\libreoffice.xcu"), Path.Combine(profile, "registrymodifications.xcu"));
    var arguments = new[] { "-env:UserInstallation=" + new Uri(Path.Combine(Temporary(), "profile")).AbsoluteUri, "--headless", "--convert-to", "pdf", "--outdir", Temporary(), Native(from) };
    using (var p = Process.Start(new ProcessStartInfo(office, Line(arguments)) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true })) {
      p.OutputDataReceived += delegate { }; p.ErrorDataReceived += delegate { };
      p.BeginOutputReadLine(); p.BeginErrorReadLine();
      if (!p.WaitForExit(seconds * 1000)) Process.Start(new ProcessStartInfo("taskkill.exe", "/F /T /PID " + p.Id) { UseShellExecute = false, CreateNoWindow = true }).WaitForExit();
    }
    var made = Directory.GetFiles(Temporary(), "*.pdf").FirstOrDefault();
    if (made == null) throw new Failure("can't draw this");
    return made;
  }
  static string Source() { return File.ReadAllText(Path.ChangeExtension(Exe, ".from")).Split('|')[0]; }

  static void Text(string path) {
    byte[] b;
    bool cut;
    using (var s = Reading(path)) {
      cut = s.Length > MaxText;
      b = new byte[Math.Min(s.Length, MaxText)];
      for (int at = 0, n; at < b.Length && (n = s.Read(b, at, b.Length - at)) > 0; at += n) { }
    }
    bool little = b.Length > 1 && b[0] == 0xff && b[1] == 0xfe, big = b.Length > 1 && b[0] == 0xfe && b[1] == 0xff;
    if (!little && !big && Array.IndexOf(b, (byte)0) >= 0) throw new Failure("not text");
    // Excel writes CSV in the system's own encoding, which is 932 on Japanese ones. As 932 takes much of what is
    // written in the others too, there have to be kana or two common kanji in a row, as in media.sh. Three half-width
    // kana in a row also say so, but in Russian and Greek those are capitals.
    // After a cut the last character may lack some bytes.
    int own = Encoding.Default.CodePage;
    bool japanese = own == 932 || Regex.IsMatch(Encoding.GetEncoding(28591).GetString(b), @"\x82[\x9f-\xf1]|\x83[\x40-\x96]|([\x88-\x97][\x40-\x7e\x80-\xfc]){2}" + (own == 1252 ? @"|[\xa6-\xdf]{3}" : ""));
    var tries = little || big ? new[] { little ? 1200 : 1201 } : japanese ? new[] { 65001, 932, own, 1252 } : new[] { 65001, own, 1252, 932 };
    string text = null;
    foreach (var page in tries) {
      var strict = Encoding.GetEncoding(page, EncoderFallback.ExceptionFallback, DecoderFallback.ExceptionFallback);
      for (int less = 0; text == null && less <= (cut ? 3 : 0) && less <= b.Length; less++)
        try { text = strict.GetString(b, 0, b.Length - less); } catch (DecoderFallbackException) { }
    }
    if (text == null) throw new Failure("unknown encoding");
    if (text != "" && text[0] == '\ufeff') text = text.Substring(1);
    if (cut) { // without the line that was cut, unless that is most of the text
      int end = text.LastIndexOf('\n', Math.Max(0, text.Length - 1)) + 1;
      if (end * 2 > text.Length) text = text.Substring(0, end);
    }
    Console.WriteLine(cut ? "cut" : "all");
    Console.Write(text);
  }

  // ---- sounds

  /// <summary>Windows doesn't know AIFF and CAF. Without compression only the order of the bytes differs from a WAV.</summary>
  static void Wav(string from, string to) {
    using (var s = Reading(from)) using (var wav = new BinaryWriter(File.Create(to))) {
      Func<int, byte[]> take = n => { var b = new byte[n]; for (int at = 0, k; at < n && (k = s.Read(b, at, n - at)) > 0; at += k) { } return b; };
      Func<int, long> number = n => take(n).Aggregate(0L, (sum, b) => sum << 8 | b);
      Func<string> name = () => Encoding.ASCII.GetString(take(4));
      bool caf = name() == "caff", real = false, little = false;
      long channels = 0, bits = 0, start = 0, size = 0;
      double rate = 0;
      var format = "NONE";
      s.Position = caf ? 8 : 12;
      while (s.Position + 12 <= s.Length) {
        var chunk = name();
        long length = number(caf ? 8 : 4), here = s.Position;
        if (length < 0) length = s.Length - here; // CAF: up to the end
        if (!caf && chunk == "COMM") {
          channels = number(2); number(4); bits = number(2);
          rate = Math.Pow(2, (number(2) & 0x7fff) - 16383 - 63) * (ulong)number(8);
          if (length >= 22) format = name();
          little = format == "sowt";
          real = format.ToLowerInvariant() == "fl32" || format.ToLowerInvariant() == "fl64";
          if (!real && !new[] { "NONE", "twos", "sowt" }.Contains(format)) throw new Failure("not a readable sound");
        } else if (caf && chunk == "desc") {
          rate = BitConverter.Int64BitsToDouble(number(8));
          if (name() != "lpcm") throw new Failure("not a readable sound");
          long flags = number(4);
          number(8); channels = number(4); bits = number(4);
          real = (flags & 1) != 0; little = (flags & 2) != 0;
        } else if (!caf && chunk == "SSND") {
          long skip = number(4);
          start = here + 8 + skip; size = length - 8 - skip;
        } else if (caf && chunk == "data") {
          start = here + 4; size = length - 4;
        }
        s.Position = here + length + (caf ? 0 : length & 1);
      }
      int width = (int)(bits + 7) / 8, frame = width * (int)channels;
      size = Math.Min(Math.Min(size, s.Length - start), int.MaxValue);
      if (channels < 1 || channels > 32 || width < 1 || width > 8 || !(rate >= 1 && rate < 1e6) || start == 0 || size < frame) throw new Failure("not a readable sound");
      size -= size % frame;
      wav.Write(Encoding.ASCII.GetBytes("RIFF")); wav.Write((uint)(36 + size)); wav.Write(Encoding.ASCII.GetBytes("WAVEfmt ")); wav.Write(16);
      wav.Write((short)(real ? 3 : 1)); wav.Write((short)channels); wav.Write((int)rate); wav.Write((int)rate * frame); wav.Write((short)frame); wav.Write((short)(width * 8));
      wav.Write(Encoding.ASCII.GetBytes("data")); wav.Write((uint)size);
      s.Position = start;
      for (long left = size; left > 0; ) {
        var part = take((int)Math.Min(left, frame * 8192));
        if (width == 1) for (int i = 0; i < part.Length; i++) part[i] ^= 0x80;
        else if (!little) for (int i = 0; i < part.Length; i += width) Array.Reverse(part, i, width);
        wav.Write(part);
        left -= part.Length;
      }
    }
  }

  static void Wave(string path, int bars, string copy) {
    if (copy != "") {
      if (!Ready(copy)) Place(copy, part => Wav(path, part));
      path = copy;
    }
    var file = Stored(path);
    double seconds = 0;
    try { seconds = Get(file.Properties.GetMusicPropertiesAsync()).Duration.TotalSeconds; } catch (Exception) { }
    byte[] pcm = null;
    int start = 0;
    try {
      // 8 kHz is plenty for an outline.
      var profile = MediaEncodingProfile.CreateWav(AudioEncodingQuality.Low);
      profile.Audio = AudioEncodingProperties.CreatePcm(8000, 1, 16);
      using (var from = Get(file.OpenReadAsync())) using (var to = new InMemoryRandomAccessStream()) {
        var job = Get(new MediaTranscoder().PrepareStreamTranscodeAsync(from, to, profile));
        if (job.CanTranscode) { // not ogg
          Wait(job.TranscodeAsync(), 50);
          pcm = Bytes(to);
        }
      }
      if (pcm != null) for (start = 12; Encoding.ASCII.GetString(pcm, start, 4) != "data"; start += 8 + BitConverter.ToInt32(pcm, start + 4)) { }
      start += 8;
    } catch (Exception) { pcm = null; }
    int samples = pcm == null ? 0 : (pcm.Length - start) / 2;
    if (seconds <= 0) seconds = samples / 8000.0; // a FLAC that was written into a pipe doesn't say
    if (seconds <= 0) throw new Failure("not a readable sound");
    Console.WriteLine(Plain(seconds));
    if (samples == 0) return;
    var peaks = new int[bars];
    for (int i = 0; i < samples; i++) {
      int bar = (int)((long)i * bars / samples);
      peaks[bar] = Math.Max(peaks[bar], Math.Abs((int)BitConverter.ToInt16(pcm, start + i * 2)));
    }
    int top = Math.Max(1, peaks.Max());
    Console.Write(string.Join(" ", peaks.Select(p => p * 100 / top)));
  }

  static int Play(string path, double from, string marker, string volume) {
    var note = Note(Process.GetCurrentProcess().Id);
    try {
      if (marker != "" && File.Exists(marker)) return 0; // the view has closed meanwhile
      string end = null;
      bool opened = false;
      using (var player = new MediaPlayer { AudioCategory = MediaPlayerAudioCategory.Media, Volume = Loud(volume, 1) }) {
        player.CommandManager.IsEnabled = false; // the keyboard's media keys belong to the music player
        player.MediaOpened += delegate { opened = true; };
        player.MediaEnded += delegate { end = ""; };
        player.MediaFailed += (_, e) => end = e.Error + " " + e.ErrorMessage;
        player.Source = MediaSource.CreateFromStorageFile(Stored(path));
        while (end == null && !opened && !(marker != "" && File.Exists(marker))) Thread.Sleep(10);
        if (from > 0) player.PlaybackSession.Position = TimeSpan.FromSeconds(from);
        if (end == null) player.Play();
        while (end == null && !(marker != "" && File.Exists(marker))) {
          double now = player.Volume, loud = Loud(volume, now);
          if (Math.Abs(loud - now) > 1e-6) player.Volume = loud;
          Thread.Sleep(50);
        }
        player.Pause();
      }
      if (!string.IsNullOrEmpty(end)) throw new Failure(end);
      return 0;
    } finally { File.Delete(note); }
  }
  /// <summary>How loud, 0 to 1, is the first thing in the volume file. It may change while a sound plays, or be half written.</summary>
  static double Loud(string file, double other) {
    if (file == "") return other;
    try {
      double loud;
      return double.TryParse(Shared(file).Split(' ')[0].Trim(), System.Globalization.NumberStyles.AllowDecimalPoint, System.Globalization.CultureInfo.InvariantCulture, out loud) && loud <= 1 ? loud : other;
    } catch (IOException) { return other; } catch (UnauthorizedAccessException) { return other; }
  }
  static string Shared(string file) {
    using (var stream = Reading(file))
    using (var reader = new StreamReader(stream)) return reader.ReadToEnd();
  }
  static void Write(string file, string text) {
    using (var stream = new FileStream(file, FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete))
    using (var writer = new StreamWriter(stream)) writer.WriteLine(text);
  }
  /// <summary>Each player has a file here, named by its pid.</summary>
  static string NoteFolder() { return Directory.CreateDirectory(Path.Combine(Path.GetDirectoryName(Exe), "players")).FullName; }
  static string[] Notes() { return Directory.GetFiles(NoteFolder()); }
  static string Note(int pid) {
    var note = Path.Combine(NoteFolder(), pid.ToString());
    using (new FileStream(note, FileMode.OpenOrCreate, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete)) return note;
  }

  static void Stop(string pid, string marker) {
    if (marker != "") {
      Directory.CreateDirectory(Path.GetDirectoryName(Native(marker)));
      File.WriteAllText(marker, "");
    }
    // Only ever our own player, even if the pid was reused.
    if (File.Exists(Path.Combine(NoteFolder(), pid))) Kill(pid);
  }
  static void Kill(string pid) {
    int id;
    for (int tries = 0; int.TryParse(pid, out id) && tries < 40; tries++) try {
      using (var p = Process.GetProcessById(id))
        if (string.Equals(p.MainModule.FileName, Exe, StringComparison.OrdinalIgnoreCase) && id != Process.GetCurrentProcess().Id) { p.Kill(); p.WaitForExit(2000); }
      break;
    } catch (ArgumentException) { break; } catch (InvalidOperationException) { break; } // it has ended
      catch (Win32Exception) { Thread.Sleep(25); } catch (NullReferenceException) { Thread.Sleep(25); } // it is only just starting, or ending
    File.Delete(Path.Combine(NoteFolder(), pid));
  }

  // ---- other programs

  /// <summary>Arguments as Windows programs take them apart again.</summary>
  static string Line(IEnumerable<string> arguments) {
    return string.Join(" ", arguments.Select(a => a != "" && !a.Any(c => char.IsWhiteSpace(c) || c == '"') ? a : "\"" + Regex.Replace(Regex.Replace(a, "(\\\\*)\"", "$1$1\\\""), "(\\\\+)$", "$1$1") + "\""));
  }

  /// <summary>Goes on after this one has ended, without its pipes: whoever reads those would wait for it.</summary>
  static Process Detached(string command, IEnumerable<string> arguments) {
    return Process.Start(new ProcessStartInfo(Exe, Line(new[] { command }.Concat(arguments))) { UseShellExecute = true, WindowStyle = ProcessWindowStyle.Hidden, WorkingDirectory = Path.GetDirectoryName(Exe) });
  }

  // This would run a program: the views ask for it only where opens() in common.js allows it.
  static void Open(string path) { using (Process.Start(new ProcessStartInfo(Native(path)) { UseShellExecute = true })) { } }
  static void Reveal(string path) {
    IntPtr item;
    uint none;
    SHParseDisplayName(Native(path), IntPtr.Zero, out item, 0, out none);
    try { SHOpenFolderAndSelectItems(item, 0, IntPtr.Zero, 0); } finally { Marshal.FreeCoTaskMem(item); }
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHParseDisplayName(string name, IntPtr context, out IntPtr item, uint ask, out uint answer);
  [DllImport("shell32.dll", PreserveSig = false)]
  static extern void SHOpenFolderAndSelectItems(IntPtr folderOrItem, uint count, IntPtr items, uint flags);

  // ---- for agents

  static string Home() { return Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Exe), @"..\..\..")); }

  /// <summary>Runs herdr-app and gives what it printed. Null if it failed.</summary>
  static string Herdr(params string[] arguments) {
    var name = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\herdr-app\herdr-app.exe");
    var own = Environment.GetEnvironmentVariable("SHOWCASE_HERDR"); // for the tests
    var start = new ProcessStartInfo(own ?? (File.Exists(name) ? name : "herdr-app"), Line(arguments)) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Utf8, StandardErrorEncoding = Utf8 };
    start.EnvironmentVariables["HERDR_APP_HOME"] = Home();
    try {
      using (var p = Process.Start(start)) {
        var errors = new StringBuilder();
        p.ErrorDataReceived += (_, e) => errors.AppendLine(e.Data);
        p.BeginErrorReadLine();
        var output = p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        said = (output + errors).Trim();
        return p.ExitCode == 0 ? output : null;
      }
    } catch (Win32Exception e) { said = e.Message; return null; }
  }
  static string said = "";
  static string Do(string command, object arguments) { return Herdr("do", command, new JavaScriptSerializer().Serialize(arguments)); }

  static int Show(string[] given) {
    if (given.Length == 0) throw new Failure("usage: showcase.exe show <file>...", 2);
    foreach (var file in given) if (!File.Exists(file)) throw new Failure("no such file: " + file);
    var files = given.Select(f => Slashes(Real(f))).ToArray();
    var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    string ls = Herdr("ls"), status = ls == null ? null : Herdr("status");
    if (status == null) throw new Failure("can't reach Herdr: it isn't running, or this runs in a sandbox that needs your permission to leave");

    // This terminal's tab and pane, or what is on screen, for a terminal without a pane.
    var shown = (IDictionary<string, object>)json.DeserializeObject(status);
    string shownTab = Field(shown, "tab"), focus = Field(shown, "focused_pane"), tab = shownTab, pane = focus, terminal = Environment.GetEnvironmentVariable("HC_TERMINAL_ID");
    foreach (var space in List(json.DeserializeObject(ls), "spaces")) foreach (var t in List(space, "tabs")) foreach (var one in List(t, "terminals"))
      if (!string.IsNullOrEmpty(terminal) && Field(one, "terminal") == terminal) { tab = Field(t, "id"); pane = Field(one, "pane"); }
    if (string.IsNullOrEmpty(pane) || string.IsNullOrEmpty(tab)) throw new Failure("no Herdr tab to show it in");

    var boxes = Directory.CreateDirectory(Path.Combine(Home(), @"data\showcase\open")).FullName;
    var box = Path.Combine(boxes, Regex.Replace(tab, "[^A-Za-z0-9_-]", "_"));
    // One at a time, or two at the same moment would open two panes.
    using (var turn = new Mutex(false, "showcase-" + Regex.Replace(Home().ToLowerInvariant(), "[^a-z0-9]", "-"))) {
      bool mine;
      try { mine = turn.WaitOne(20000); } catch (AbandonedMutexException) { mine = true; }
      if (!mine) throw new Failure("Showcase is busy with other files");
      try {
        bool open = false;
        // Resizing by nothing changes nothing, but says whether the pane still exists, also in a hidden tab.
        if (File.Exists(box + ".pane") && File.ReadAllText(box + ".pane").Trim() != "") {
          Do("pane.resize", new Dictionary<string, object> { { "pane", File.ReadAllText(box + ".pane").Trim() }, { "direction", "left" }, { "px", 0 } });
          open = !said.Contains("no pane");
        }
        if (!open && tab == shownTab) open = Herdr("do", "showcase.wake") != null; // a layout's own copy, or the dialog
        // What was given a moment ago stays until Showcase has seen it.
        if (File.Exists(box) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(box)).TotalSeconds < 2) Thread.Sleep(1000);
        File.WriteAllText(box, string.Concat(files.Select(f => f + "\n")), Utf8);
        if (!open) {
          var answer = Do("pane.split", new Dictionary<string, object> { { "direction", "right" }, { "pane", pane }, { "mod", "showcase" }, { "props", new Dictionary<string, object> { { "from", pane } } } });
          if (answer == null) throw new Failure(said);
          File.WriteAllText(box + ".pane", Regex.Match(answer, "\"pane\": *\"([^\"]*)\"").Groups[1].Value, Utf8);
          if (tab == shownTab) Do("pane.focus", new Dictionary<string, object> { { "pane", focus } });
        }
      } finally { turn.ReleaseMutex(); }
    }
    Console.WriteLine("shown in Showcase:\n" + string.Join("\n", files));
    return 0;
  }
  static string Field(object from, string name) {
    object value = null;
    var fields = from as IDictionary<string, object>;
    if (fields != null) fields.TryGetValue(name, out value);
    return value as string ?? "";
  }
  static IEnumerable List(object from, string name) {
    object value = null;
    var fields = from as IDictionary<string, object>;
    if (fields != null) fields.TryGetValue(name, out value);
    return value as IEnumerable ?? new object[0];
  }

  static void OnRead(string[] a) {
    if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("HC_TERMINAL_ID"))) return;
    try {
      var file = Arg(a, 0);
      if (file == "") {
        var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        var call = json.DeserializeObject(new StreamReader(Console.OpenStandardInput(), Utf8).ReadToEnd()) as IDictionary<string, object>;
        if (call == null || Field(call, "agent_id") != "") return;
        string root = Field(call, "rootConversationId");
        if (root != "" && root != Field(call, "conversationId")) return;
        object made, input;
        call.TryGetValue("toolCall", out made);
        var tool = Field(call, "tool_name") + Field(call, "toolName") + Field(made, "name");
        if (!new[] { "Read", "view_image", "read_file", "view" }.Contains(tool)) return;
        if (!call.TryGetValue("tool_input", out input) && !call.TryGetValue("toolArgs", out input) && made is IDictionary<string, object>)
          ((IDictionary<string, object>)made).TryGetValue("args", out input);
        if (input is string) input = json.DeserializeObject((string)input);
        file = new[] { "file_path", "filePath", "path", "Path" }.Select(n => Field(input, n)).FirstOrDefault(f => f != "") ?? "";
        if (file == "") return;
        file = Path.Combine(Field(call, "cwd"), file);
      }
      if (new[] { "png", "jpg", "jpeg", "gif", "webp" }.Contains(Type(file)) && File.Exists(file)) using (Detached("show", new[] { Native(file) })) { }
    } catch (Exception) { } // a hook never gets in the agent's way
  }
}
