# Life dashboard: the cat on your desktop, version 1.
#
# Lets the dashboard's cat live among your desktop icons. Drag him out of the dashboard, and back over it to take him in.
#
# To set up: run this file. To remove: right-click the cat and choose "Remove from this computer", or run this file again and type R.
#
# What it puts on this computer: a folder called LifeDashboardCat in your local app data, and a shortcut in your Startup folder.
# It needs no administrator rights and never uses the internet. It listens on this computer only (127.0.0.1, port 47315),
# and only answers your dashboard's own address, which can send him out, call him in, change his coat and make him speak.
#
# Icons: he may slide up to two of them along by one place. Only where they stand changes, never the files. They go back when he goes
# in, when you close him, or when you choose "Put the icons back". "May move icons" in his menu turns that off.
#
# For Windows PowerShell 5.1, which comes with Windows. Keep this file plain ASCII.
param([switch]$Background, [string]$Folder = '', [string]$Site = 'https://hush3649.github.io', [switch]$Trial)
$ErrorActionPreference = 'Stop'
if (-not $Folder) { $Folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'LifeDashboardCat' }
$Installed = Join-Path $Folder 'desktop-cat.ps1'
$StopFile = Join-Path $Folder 'stop'
$Shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Life dashboard cat.lnk'
$RunArguments = "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Installed`" -Background"

$Code = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Dict = System.Collections.Generic.Dictionary<string, object>;

namespace LifeCat {

// ---------------------------------------------------------------- Windows itself
[StructLayout(LayoutKind.Sequential)] public struct Pt { public int X, Y; public Pt(int x, int y) { X = x; Y = y; } }
[StructLayout(LayoutKind.Sequential)] public struct Box { public int L, T, R, B; }

[ComImport, Guid("6d5140c1-7436-11ce-8034-00aa006009fa"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IServices { [PreserveSig] int QueryService(ref Guid service, ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object found); }
[ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IBrowser {
  void GetWindow(out IntPtr h); void Help(bool on); void A1(); void A2(); void A3(); void A4(); void A5(); void A6(); void A7(); void A8(); void A9(); void A10();
  [PreserveSig] int QueryActiveShellView([MarshalAs(UnmanagedType.IUnknown)] out object view);
}
// The desktop's own list of icons: what is where, and "put this one there".
[ComImport, Guid("1AF3A467-214F-4298-908E-06B03E0B39F9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IIcons {
  void GetCurrentViewMode(out uint mode); void SetCurrentViewMode(uint mode); void GetFolder(ref Guid id, out IntPtr folder);
  [PreserveSig] int Item(int index, out IntPtr id); [PreserveSig] int ItemCount(uint flags, out int count);
  void Items(uint flags, ref Guid id, out IntPtr items); void GetSelectionMarkedItem(out int i); void GetFocusedItem(out int i);
  [PreserveSig] int GetItemPosition(IntPtr id, out Pt at); [PreserveSig] int GetSpacing(ref Pt size); void GetDefaultSpacing(out Pt size);
  [PreserveSig] int GetAutoArrange(); void SelectItem(int i, uint flags);
  [PreserveSig] int SelectAndPositionItems(uint count, [In, MarshalAs(UnmanagedType.LPArray)] IntPtr[] ids, [In, MarshalAs(UnmanagedType.LPArray)] Pt[] at, uint flags);
  void B1(); void B2(); void B3(); void B4(); void B5(); void B6(); void B7(); void B8(); void B9(); void B10(); void B11(); void B12(); void B13(); void B14(); void B15(); void B16(); void B17(); void B18(); void B19();
  [PreserveSig] int GetViewModeAndIconSize(out int mode, out int size);
}

static class Win {
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Box r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint how);
  [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out Pt p);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);
  [DllImport("shell32.dll")] public static extern int SHGetNameFromIDList(IntPtr id, uint kind, out IntPtr name);
  public static string ClassOf(IntPtr h) { var s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
  public static string TextOf(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static bool IsDesktop(IntPtr h) { var c = ClassOf(h); return c == "Progman" || c == "WorkerW"; }
  public static bool Pressed() { return (GetAsyncKeyState(GetSystemMetrics(23) != 0 ? 2 : 1) & 0x8000) != 0; }
  // The window under a point, leaving out one of ours.
  public static IntPtr Under(Pt p, IntPtr mine) {
    for (var h = GetTopWindow(IntPtr.Zero); h != IntPtr.Zero; h = GetWindow(h, 2)) {
      Box r;
      if (h == mine || !IsWindowVisible(h) || IsIconic(h) || (GetWindowLong(h, -20) & 0x20) != 0) continue;
      if (GetWindowRect(h, out r) && p.X >= r.L && p.X < r.R && p.Y >= r.T && p.Y < r.B) return h;
    }
    return IntPtr.Zero;
  }
}

// One desktop icon, in screen pixels.
class Icon { public string Key; public int X, Y; public Pt At; public IntPtr Id; }

class Desktop {
  public int Size = 48; public Pt Cell = new Pt(76, 100); public bool Arranged; public string Problem = "";
  public List<Icon> Icons = new List<Icon>();
  object found; IntPtr list; DateTime read = DateTime.MinValue;

  IIcons View() {
    if (found != null) return (IIcons)found;
    var windows = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39")));
    var a = new object[] { 0, null, 8, 0, 1 };
    var byRef = new System.Reflection.ParameterModifier(5); byRef[0] = byRef[1] = byRef[3] = true;
    var desk = windows.GetType().InvokeMember("FindWindowSW", System.Reflection.BindingFlags.InvokeMethod, null, windows, a, new[] { byRef }, null, null);
    Guid top = new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837"), id = typeof(IBrowser).GUID;
    object browser, view;
    if (((IServices)desk).QueryService(ref top, ref id, out browser) != 0) throw new Exception("no desktop browser");
    if (((IBrowser)browser).QueryActiveShellView(out view) != 0) throw new Exception("no desktop view");
    IntPtr h; ((IBrowser)browser).GetWindow(out h);
    list = Win.FindWindowEx(Win.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null), IntPtr.Zero, "SysListView32", null);
    if (list == IntPtr.Zero) for (var w = IntPtr.Zero; list == IntPtr.Zero && (w = Win.FindWindowEx(IntPtr.Zero, w, "WorkerW", null)) != IntPtr.Zero;)
      list = Win.FindWindowEx(Win.FindWindowEx(w, IntPtr.Zero, "SHELLDLL_DefView", null), IntPtr.Zero, "SysListView32", null);
    found = view;
    return (IIcons)view;
  }
  static string NameOf(IntPtr id) {
    IntPtr s; if (Win.SHGetNameFromIDList(id, 0x80028000, out s) != 0) return "";
    var t = Marshal.PtrToStringUni(s); Marshal.FreeCoTaskMem(s); return t;
  }
  // Reads the icons again, at most every few seconds.
  public void Read(bool now) {
    if (!now && (DateTime.UtcNow - read).TotalSeconds < 6) return;
    read = DateTime.UtcNow;
    foreach (var i in Icons) Marshal.FreeCoTaskMem(i.Id);
    Icons = new List<Icon>();
    try {
      var v = View(); int n, mode, size; Box r;
      Arranged = v.GetAutoArrange() == 0;
      if (v.GetViewModeAndIconSize(out mode, out size) == 0 && size > 0) Size = size;
      var c = new Pt(); if (v.GetSpacing(ref c) == 0 && c.X > 0) Cell = c;
      if (!Win.IsWindowVisible(list) || !Win.GetWindowRect(list, out r)) return;
      if (v.ItemCount(2, out n) != 0) return;
      for (int i = 0; i < n && i < 300; i++) {
        IntPtr id; Pt p;
        if (v.Item(i, out id) != 0) continue;
        if (v.GetItemPosition(id, out p) != 0) { Marshal.FreeCoTaskMem(id); continue; }
        Icons.Add(new Icon { Key = NameOf(id), Id = id, At = p, X = r.L + p.X, Y = r.T + p.Y });
      }
      Problem = "";
    } catch (Exception e) { found = null; Problem = e.Message; } // Explorer restarted, or there is no desktop
  }
  public Icon Find(string key) { return Icons.FirstOrDefault(i => i.Key == key); }
  public bool Put(Icon i, Pt to) {
    try { return View().SelectAndPositionItems(1, new[] { i.Id }, new[] { to }, 0x80) == 0; } catch { found = null; return false; }
  }
}

// ---------------------------------------------------------------- What the dashboard sends
class Move { public string Body = "sit"; public List<KeyValuePair<int, double>> Show = new List<KeyValuePair<int, double>>(); public bool Hold; }
class Step { public string Pose = "idle", Prop; public double Ms; public int Frame; public Spot To; public double Lift, FromLine = -1, ToLine = -1; public Action Then; public string Say; }
class Act { public string Id, Group, Label, Prop; public double Weight, Chase; public List<Step> Steps = new List<Step>(); public List<string> After = new List<string>(); }
// Where his feet are, in screen pixels. On: the icon that holds him up, or nothing for the floor.
class Spot { public double X, Y; public string On; public Spot(double x, double y, string on) { X = x; Y = y; On = on; } }

class Look {
  public string Name = "Your cat"; public BitmapSource Sheet, Props; public int Row, Passing = 80; public bool Calm;
  public Dictionary<string, int> Frames = new Dictionary<string, int>(); public List<string> PropNames = new List<string>();
  public Dictionary<string, Move> Moves = new Dictionary<string, Move>(); public Dictionary<string, List<int>> Between = new Dictionary<string, List<int>>();
  public List<Act> Acts = new List<Act>(), Asks = new List<Act>();
  static IEnumerable<object> L(object o) { return o is System.Collections.IEnumerable && !(o is string) ? ((System.Collections.IEnumerable)o).Cast<object>() : new object[0]; }
  static double N(object o) { return Convert.ToDouble(o, System.Globalization.CultureInfo.InvariantCulture); }
  static string S(Dict d, string k) { object v; return d.TryGetValue(k, out v) && v != null ? v.ToString() : ""; }
  static BitmapSource Picture(string url) {
    var at = url.IndexOf("base64,", StringComparison.Ordinal);
    if (at < 0) throw new Exception("not a picture");
    var b = new BitmapImage(); b.BeginInit(); b.CacheOption = BitmapCacheOption.OnLoad; b.StreamSource = new MemoryStream(Convert.FromBase64String(url.Substring(at + 7))); b.EndInit();
    // One pixel in the file is one unit here, whatever the file says about inches.
    var f = new FormatConvertedBitmap(b, PixelFormats.Pbgra32, null, 0); var px = new byte[f.PixelWidth * f.PixelHeight * 4]; f.CopyPixels(px, f.PixelWidth * 4, 0);
    var w = BitmapSource.Create(f.PixelWidth, f.PixelHeight, 96, 96, PixelFormats.Pbgra32, null, px, f.PixelWidth * 4); w.Freeze(); return w;
  }
  static List<Step> StepsOf(object o) {
    return L(o).Select(s => { var p = L(s).ToList(); return new Step { Pose = p[0].ToString(), Ms = Math.Min(120000, N(p[1])), Frame = p.Count > 2 && p[2] != null ? (int)N(p[2]) : 0 }; }).ToList();
  }
  static Act ActOf(Dict d) { return new Act { Id = S(d, "id"), Group = S(d, "group"), Label = S(d, "label"), Prop = S(d, "prop"), Weight = d.ContainsKey("weight") ? N(d["weight"]) : 1, Chase = d.ContainsKey("chase") ? N(d["chase"]) : 0, Steps = StepsOf(d["steps"]), After = d.ContainsKey("after") ? L(d["after"]).Select(a => a.ToString()).ToList() : new List<string>() }; }
  public static Look From(Dict d) {
    var k = new Look { Name = S(d, "name"), Sheet = Picture(S(d, "sheet")), Props = Picture(S(d, "props")), Row = (int)N(d["row"]), Passing = (int)N(d["passing"]), Calm = d.ContainsKey("calm") && (bool)d["calm"] };
    if (k.Name.Length > 40) k.Name = k.Name.Substring(0, 40);
    var i = 0; foreach (var f in L(d["frames"])) k.Frames[f.ToString()] = i++;
    k.PropNames = L(d["propNames"]).Select(p => p.ToString()).ToList();
    foreach (var m in (Dict)d["moves"]) {
      var v = (Dict)m.Value; var move = new Move { Body = S(v, "body"), Hold = S(v, "from") == "-1" };
      foreach (var s in L(v["show"])) { var p = L(s).ToList(); move.Show.Add(new KeyValuePair<int, double>(k.Frames[p[0].ToString()], Math.Max(20, N(p[1])))); }
      k.Moves[m.Key] = move;
    }
    foreach (var b in (Dict)d["between"]) k.Between[b.Key] = L(b.Value).Select(f => k.Frames[f.ToString()]).ToList();
    k.Acts = L(d["acts"]).Select(a => ActOf((Dict)a)).ToList(); k.Asks = L(d["asks"]).Select(a => ActOf((Dict)a)).ToList();
    foreach (var need in new[] { "idle", "walk", "run", "leap", "held", "climb", "crouch", "sleep" }) if (!k.Moves.ContainsKey(need)) throw new Exception("missing " + need);
    if (k.Row < 0 || (k.Row + 1) * 48 > k.Sheet.PixelHeight || k.Frames.Count * 48 > k.Sheet.PixelWidth) throw new Exception("the pictures do not fit");
    return k;
  }
}

// ---------------------------------------------------------------- The cat
class Cat : Window {
  const int WIDE = 260; // room for what he says, in units of this window
  readonly string folder, site; readonly bool trial;
  readonly Random dice = new Random(); readonly Desktop desk = new Desktop(); readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  Look look; public bool Out; bool held, mine, top, mayMove = true; int size; double fed; Dict over;
  string title = ""; DateTime heard = DateTime.MinValue, aloft = DateTime.MinValue, hush = DateTime.MinValue;
  readonly Canvas room = new Canvas(); readonly Image body = new Image(), toy = new Image(); readonly Border bubble = new Border(); readonly TextBlock words = new TextBlock(), zzz = new TextBlock(); readonly System.Windows.Shapes.Ellipse light = new System.Windows.Shapes.Ellipse();
  readonly ScaleTransform flip = new ScaleTransform(1, 1); readonly DispatcherTimer timer = new DispatcherTimer(DispatcherPriority.Render); IntPtr me;
  double x, y, line = -1, dpi = 1, S = 2; string on; bool right; double restless;
  readonly Queue<Step> plan = new Queue<Step>(); Step now; double gone; Spot from; double lineFrom; DateTime last = DateTime.UtcNow, checkedAt = DateTime.MinValue;
  string pose = ""; Move move; readonly List<KeyValuePair<int, double>> film = new List<KeyValuePair<int, double>>(); int passes, at; double shown; int column = -1, drawnRow = -1; string toyName = ""; int toyFrame = -1; double clock;
  // Icons he has moved: where each was, and where he left it.
  readonly Dictionary<string, int[]> moved = new Dictionary<string, int[]>();
  readonly Dictionary<string, BitmapSource> cells = new Dictionary<string, BitmapSource>();
  Pt pressedAt; Box area;

  public Cat(string folder, string site, bool trial) {
    this.folder = folder; this.site = site; this.trial = trial;
    WindowStyle = WindowStyle.None; AllowsTransparency = true; Background = null; ShowInTaskbar = false; ShowActivated = false; ResizeMode = ResizeMode.NoResize; Title = "Desktop cat"; UseLayoutRounding = true;
    RenderOptions.SetBitmapScalingMode(body, BitmapScalingMode.NearestNeighbor); RenderOptions.SetBitmapScalingMode(toy, BitmapScalingMode.NearestNeighbor);
    body.RenderTransform = flip; body.RenderTransformOrigin = new Point(.5, .5); body.Cursor = Cursors.Hand; toy.IsHitTestVisible = false;
    words.TextWrapping = TextWrapping.Wrap; words.Foreground = new SolidColorBrush(Color.FromRgb(0xE9, 0xEC, 0xF5)); words.FontFamily = new FontFamily("Segoe UI"); words.FontSize = 13; words.MaxWidth = 210;
    bubble.Child = words; bubble.Background = new SolidColorBrush(Color.FromArgb(0xEE, 0x16, 0x1A, 0x2B)); bubble.BorderBrush = new SolidColorBrush(Color.FromArgb(0x40, 255, 255, 255)); bubble.BorderThickness = new Thickness(1); bubble.CornerRadius = new CornerRadius(10); bubble.Padding = new Thickness(11, 7, 11, 8); bubble.IsHitTestVisible = false; bubble.Visibility = Visibility.Hidden;
    zzz.Foreground = new SolidColorBrush(Color.FromRgb(0xC9, 0xD3, 0xEE)); zzz.FontFamily = new FontFamily("Segoe UI"); zzz.FontWeight = FontWeights.SemiBold; zzz.FontSize = 12; zzz.IsHitTestVisible = false;
    zzz.Effect = new System.Windows.Media.Effects.DropShadowEffect { BlurRadius = 3, ShadowDepth = 0, Opacity = .9 };
    light.IsHitTestVisible = false; light.Visibility = Visibility.Hidden;
    foreach (UIElement e in new UIElement[] { body, toy, light, zzz, bubble }) room.Children.Add(e);
    Content = room;
    body.MouseLeftButtonDown += (s, e) => { Win.GetCursorPos(out pressedAt); mine = true; Stop("look", 4000); e.Handled = true; };
    body.MouseRightButtonUp += (s, e) => { e.Handled = true; OpenMenu(); };
    SourceInitialized += (s, e) => {
      me = new WindowInteropHelper(this).Handle;
      Win.SetWindowLong(me, -20, Win.GetWindowLong(me, -20) | 0x08000000 | 0x80); // never takes the keyboard, never in Alt Tab
    };
    timer.Interval = TimeSpan.FromMilliseconds(33); timer.Tick += (s, e) => { try { Tick(); } catch (Exception x) { Note(x); } };
  }
  void Note(Exception e) { try { File.AppendAllText(Path.Combine(folder, "problems.txt"), DateTime.Now.ToString("s") + " " + e + "\r\n"); } catch { } }

  // ---- Kept between starts
  public void Wake() {
    new WindowInteropHelper(this).EnsureHandle();
    dpi = HwndSource.FromHwnd(me).CompositionTarget.TransformToDevice.M11;
    try {
      var d = json.Deserialize<Dict>(File.ReadAllText(Path.Combine(folder, "state.json")));
      size = (int)d["size"]; top = (bool)d["top"]; mayMove = (bool)d["mayMove"]; fed = Convert.ToDouble(d["fed"]);
      foreach (var m in (Dict)d["moved"]) moved[m.Key] = ((System.Collections.IEnumerable)m.Value).Cast<object>().Select(Convert.ToInt32).ToArray();
      look = Look.From(json.Deserialize<Dict>(File.ReadAllText(Path.Combine(folder, "look.json"))));
      if ((bool)d["out"]) { Measure(); Floor(); x = area.L + (area.R - area.L) * .7; ComeOut(); }
    } catch (FileNotFoundException) { } catch (Exception e) { Note(e); }
    if (!Out && moved.Count > 0) PutBack();
    timer.Start();
  }
  void Keep() {
    try { File.WriteAllText(Path.Combine(folder, "state.json"), json.Serialize(new Dict { { "out", Out }, { "size", size }, { "top", top }, { "mayMove", mayMove }, { "fed", fed }, { "moved", moved } })); } catch (Exception e) { Note(e); }
  }

  // ---- What the dashboard may ask. Everything arrives on this window's own thread.
  public string Answer(string what, string text) {
    var d = text.Length > 0 ? json.Deserialize<Dict>(text) : new Dict(); object v;
    heard = DateTime.UtcNow;
    if (d.TryGetValue("title", out v) && v is string) title = (string)v;
    if (d.TryGetValue("fed", out v) && v != null) fed = Math.Max(fed, Convert.ToDouble(v));
    if (d.TryGetValue("look", out v) && v is Dict) {
      look = Look.From((Dict)v); cells.Clear(); column = -1; toyFrame = -1; pose = "";
      try { File.WriteAllText(Path.Combine(folder, "look.json"), json.Serialize(v)); } catch (Exception e) { Note(e); }
    }
    if (what == "carry" && look != null) { over = null; held = true; mine = false; Measure(); ComeOut(); Carry(); }
    else if (what == "out" && look != null) { over = null; Measure(); Floor(); x = area.L + (area.R - area.L) * (.35 + dice.NextDouble() * .4); y = area.T + 60; ComeOut(); Fall(); }
    else if (what == "home") GoIn(null);
    else if (what == "say" && Out && d.TryGetValue("text", out v)) { Stop("happy", 1800); Say(v.ToString(), 5); }
    else if (what == "look" && Out) { if (!held) Stop("idle", 800); }
    else if (trial && what == "do" && Out) { Do(d["act"].ToString()); }
    var a = new Dict { { "v", 1 }, { "out", Out }, { "fed", fed } };
    if (!Out && over != null) { a["over"] = over; over = null; }
    if (trial) { a["pose"] = pose; a["x"] = x; a["y"] = y; a["on"] = on; a["line"] = line; a["icons"] = desk.Icons.Select(i => new object[] { i.Key, i.X, i.Y }).ToList(); a["cell"] = new[] { desk.Cell.X, desk.Cell.Y, desk.Size }; a["problem"] = desk.Problem; a["arranged"] = desk.Arranged; a["moved"] = moved; a["area"] = new[] { area.L, area.T, area.R, area.B }; a["S"] = S; }
    return json.Serialize(a);
  }
  void ComeOut() { Out = true; plan.Clear(); now = null; line = -1; Resize(); if (!IsVisible) Show(); desk.Read(true); aloft = DateTime.UtcNow.AddSeconds(3); Level(); Keep(); }
  void GoIn(Dict where) { over = where; held = mine = false; Out = false; plan.Clear(); now = null; PutBack(); Hide(); Keep(); }
  public void Leave() { PutBack(); Keep(); }

  // ---- Sizes. Everything below is in screen pixels; only Paint turns them into the window's units.
  void Resize() { S = Math.Max(1, Math.Round(1.5 * dpi + .25) + size); Width = WIDE; Height = 48 * S / dpi + 90; body.Width = body.Height = 48 * S / dpi; toy.Width = toy.Height = 16 * S / dpi; }
  void Measure() {
    Pt p; if (held) Win.GetCursorPos(out p); else p = new Pt((int)x, (int)y - 4);
    var r = System.Windows.Forms.Screen.FromPoint(new System.Drawing.Point(p.X, p.Y)).WorkingArea;
    area = new Box { L = r.Left, T = r.Top, R = r.Right, B = r.Bottom };
  }
  void Floor() { y = area.B; on = null; }
  // Beneath your windows, unless you are looking at the desktop itself or chose otherwise. Just dropped, he stays in sight for a moment.
  void Level() {
    var f = Win.GetForegroundWindow(); var above = held || mine || DateTime.UtcNow < aloft || Win.IsDesktop(f);
    if (!above && top) { Box r; var s = System.Windows.Forms.Screen.FromHandle(f).Bounds; above = !(Win.GetWindowRect(f, out r) && r.L <= s.Left && r.T <= s.Top && r.R >= s.Right && r.B >= s.Bottom); }
    Win.SetWindowPos(me, new IntPtr(above ? -1 : -2), 0, 0, 0, 0, 0x13);
    if (!above) Win.SetWindowPos(me, new IntPtr(1), 0, 0, 0, 0, 0x13);
  }

  // ---- Every moment
  void Tick() {
    var t = DateTime.UtcNow; var ms = Math.Min(200, (t - last).TotalMilliseconds); last = t;
    if (!Out || look == null) return;
    clock += ms;
    if ((t - checkedAt).TotalMilliseconds > 700) { checkedAt = t; Level(); if (!held && now != null && now.To == null) Steady(); }
    if (mine && !held) { Pt p; Win.GetCursorPos(out p); if (!Win.Pressed()) { mine = false; Touched(); } else if (Math.Abs(p.X - pressedAt.X) + Math.Abs(p.Y - pressedAt.Y) > 8) held = true; }
    if (held) { if (Win.Pressed()) Carry(); else LetGo(); }
    else Live(ms);
    if (!Out) return;
    Film(ms); Paint();
    var calm = !held && now != null && now.To == null && now.Ms - gone > 1500 && (pose == "sleep" || pose == "flop" || pose == "loaf");
    timer.Interval = TimeSpan.FromMilliseconds(calm && now.Prop != "zzz" ? 120 : calm ? 66 : 33);
  }
  void Carry() { Pt p; Win.GetCursorPos(out p); plan.Clear(); now = null; line = -1; on = null; SetPose("held"); x = p.X; y = p.Y + 35 * S; Say("", 0); }
  void LetGo() {
    held = mine = false;
    Pt p; Win.GetCursorPos(out p); Box r;
    var h = Win.Under(p, me);
    // Over the dashboard, as long as it is listening: he goes in.
    if (title.Length > 0 && (DateTime.UtcNow - heard).TotalSeconds < 4 && Win.TextOf(h).StartsWith(title, StringComparison.Ordinal) && Win.GetWindowRect(h, out r)) {
      GoIn(new Dict { { "x", (p.X - r.L) / (double)Math.Max(1, r.R - r.L) }, { "y", (p.Y - r.T) / (double)Math.Max(1, r.B - r.T) }, { "title", title } });
      return;
    }
    Measure(); desk.Read(true); aloft = DateTime.UtcNow.AddSeconds(4); Fall();
  }
  // Down onto whatever is below: an icon, or the floor.
  void Fall() {
    plan.Clear(); now = null; line = -1; x = Clamp(x); var to = new Spot(x, area.B, null);
    foreach (var i in desk.Icons) { var s = TopOf(i); if (Math.Abs(s.X - x) < desk.Size * .75 && s.Y >= y - desk.Size && s.Y < to.Y) to = s; }
    plan.Enqueue(new Step { Pose = "leap", To = to, Ms = Math.Max(160, Math.Sqrt(Math.Max(0, to.Y - y)) * 24) });
    Add("crouch", 380); Add("stand", 600); Add(dice.Next(2) == 0 ? "wash" : "idle", 1700);
  }
  double Clamp(double v) { return Math.Max(area.L + 20 * S, Math.Min(area.R - 20 * S, v)); }
  void Stop(string p, double ms) { plan.Clear(); now = null; if (line >= 0) { line = -1; Floor(); } Add(p, ms); }
  void Add(string p, double ms) { plan.Enqueue(new Step { Pose = p, Ms = ms }); }
  void Say(string t, double seconds) { words.Text = t.Length > 160 ? t.Substring(0, 160) : t; hush = DateTime.UtcNow.AddSeconds(seconds); }
  // A click, not a drag. He likes it, and gets off an icon that you may be trying to reach.
  void Touched() { Stop("happy", 1500); if (on != null || y < area.B - 5) Down(); }

  void Live(double ms) {
    if (now == null) {
      if (plan.Count == 0) { Measure(); desk.Read(false); Plan(); }
      if (plan.Count == 0) Add("idle", 1000);
      now = plan.Dequeue(); gone = 0; from = new Spot(x, y, on); lineFrom = now.FromLine;
      if (now.Say != null) Say(now.Say, 4.5);
      if (now.To != null && Math.Abs(now.To.X - x) > 2 && now.Pose != "climb") right = now.To.X > x;
      SetPose(now.Pose);
    }
    gone += ms;
    var k = now.Ms <= 0 ? 1 : Math.Min(1, gone / now.Ms);
    if (now.To != null) {
      x = from.X + (now.To.X - from.X) * k;
      var h = now.Lift; var e = now.Pose == "leap" && h == 0 ? k * k : k;
      y = from.Y + (now.To.Y - from.Y) * e - h * 4 * k * (1 - k); on = k >= 1 ? now.To.On : null;
    }
    line = now.FromLine;
    if (k >= 1) { var done = now; now = null; if (done.Then != null) done.Then(); }
  }
  // What he is on may have been moved, deleted or hidden.
  void Steady() {
    if (on == null) { if (line < 0 && now.Pose != "climb" && Math.Abs(y - area.B) > 3) { var b = area.B; Measure(); if (Math.Abs(y - area.B) > 3 || b != area.B) Fall(); } return; }
    desk.Read(false); var i = desk.Find(on);
    if (i == null) { on = null; Fall(); return; }
    var s = TopOf(i); if (Math.Abs(s.X - x) > desk.Size * .6 || Math.Abs(s.Y - y) > 3) Fall();
  }

  // ---- Getting about
  Spot TopOf(Icon i) { return new Spot(i.X + desk.Size / 2.0, i.Y + 3, i.Key); }
  void Go(double to, string how) { to = Clamp(to); var speed = (how == "run" ? 300 : 62) * S; plan.Enqueue(new Step { Pose = how, To = new Spot(to, area.B, null), Ms = Math.Max(250, Math.Abs(to - EndX()) / speed * 1000) }); }
  double EndX() { for (var n = plan.Count - 1; n >= 0; n--) { var s = plan.ElementAt(n); if (s.To != null) return s.To.X; } return now != null && now.To != null ? now.To.X : x; }
  double EndY() { for (var n = plan.Count - 1; n >= 0; n--) { var s = plan.ElementAt(n); if (s.To != null) return s.To.Y; } return now != null && now.To != null ? now.To.Y : y; }
  void Leap(Spot to) {
    double dx = to.X - EndX(), dy = to.Y - EndY(), d = Math.Sqrt(dx * dx + dy * dy);
    Add("crouch", 700 + dice.Next(500));
    plan.Enqueue(new Step { Pose = "leap", To = to, Ms = 300 + d / S * .9, Lift = (dy > 0 ? 8 : 16) * S }); Add("crouch", 200);
  }
  void Down() { var to = Clamp(x + (dice.Next(2) * 2 - 1) * (40 + dice.Next(60)) * S); Leap(new Spot(to, area.B, null)); }
  // Close enough to jump to from there.
  bool Near(double fx, double fy, Spot to) { var up = fy - to.Y; return up < 130 * S && up > -260 * S && Math.Abs(to.X - fx) < 150 * S && (Math.Abs(to.X - fx) > 4 || Math.Abs(up) > 4); }
  T Any<T>(IList<T> l) { return l[dice.Next(l.Count)]; }
  List<Icon> Standable() { return desk.Icons.Where(i => { var s = TopOf(i); return s.X > area.L && s.X < area.R && s.Y > area.T + 40 * S && s.Y < area.B; }).ToList(); }
  // Up the side of the screen nearest to there, paw over paw. His feet are on the edge.
  void Wall(bool rightSide, double height) {
    var wx = rightSide ? area.R - 21 * S : area.L + 21 * S;
    Go(wx, "walk"); plan.Enqueue(new Step { Pose = "look", Ms = 900, Then = () => { right = rightSide; } });
    plan.Enqueue(new Step { Pose = "climb", To = new Spot(wx, height, null), Ms = Math.Abs(area.B - height) / (46 * S) * 1000 });
  }
  bool ToIcon() {
    var all = Standable(); if (all.Count == 0) return false;
    var near = all.Where(i => i.Key != on && Near(x, y, TopOf(i))).ToList();
    if (near.Count > 0) { Leap(TopOf(Any(near))); return true; }
    if (on != null || y < area.B - 5) return false;
    var i2 = Any(all); var t = TopOf(i2);
    if (area.B - t.Y < 130 * S) { Go(t.X + (x < t.X ? -1 : 1) * 60 * S, x < t.X ^ dice.Next(4) == 0 ? "walk" : "run"); Leap(t); return true; }
    var side = area.R - t.X < t.X - area.L; var gap = side ? area.R - t.X : t.X - area.L;
    if (gap > 230 * S) return false;
    Wall(side, Math.Min(area.B, t.Y + 20 * S)); plan.Enqueue(new Step { Pose = "leap", To = t, Ms = 420, Lift = 14 * S }); Add("crouch", 250);
    return true;
  }
  // Gets half way up, loses his grip, and acts as if nothing had happened.
  void Slip() {
    var side = dice.Next(2) == 0; var h = area.B - (70 + dice.Next(110)) * S;
    Wall(side, h); var wx = side ? area.R - 21 * S : area.L + 21 * S;
    for (var n = 0; n < 2; n++) { plan.Enqueue(new Step { Pose = "climb", To = new Spot(wx, h + 9 * S, null), Ms = 240 }); plan.Enqueue(new Step { Pose = "climb", To = new Spot(wx, h, null), Ms = 420 }); }
    plan.Enqueue(new Step { Pose = "climb", To = new Spot(wx, area.B - 12 * S, null), Ms = 800 }); plan.Enqueue(new Step { Pose = "leap", To = new Spot(wx + (side ? -14 : 14) * S, area.B, null), Ms = 200 });
    Add("crouch", 400); Add("look", 1100); Add("wash", 1900);
  }
  // Behind something: the part of him below `edge` is not drawn. Up for a look, and down again.
  void Peek(double px, double edge, int times, Spot after) {
    Action<string, double, double> to = (p, feet, ms) => plan.Enqueue(new Step { Pose = p, To = new Spot(px, edge + feet * S, null), Ms = ms, FromLine = edge });
    var low = 46.0; var eyes = 19.0;
    to("crouch", low, 260);
    for (var n = 0; n < times; n++) { plan.Enqueue(new Step { Pose = "idle", Ms = 700 + dice.Next(1500), FromLine = edge }); to("idle", eyes, 420); plan.Enqueue(new Step { Pose = "look", Ms = 1100 + dice.Next(1600), FromLine = edge }); to("idle", low, 160); }
    plan.Enqueue(new Step { Pose = "idle", Ms = 900, FromLine = edge });
    plan.Enqueue(new Step { Pose = "leap", To = after, Ms = 420, Lift = 18 * S, FromLine = edge, Say = dice.Next(4) == 0 ? "Boo!" : null });
    Add("happy", 1300);
  }
  void HideAway() {
    var i = on == null ? null : desk.Find(on);
    if (i != null) { var s = TopOf(i); Peek(s.X, i.Y + desk.Size * .12, 1 + dice.Next(3), s); return; }
    if (y < area.B - 5) return;
    var px = Clamp(x); Peek(px, area.B, 1 + dice.Next(3), new Spot(Clamp(px + (dice.Next(2) * 2 - 1) * 50 * S), area.B, null));
  }

  // ---- Moving an icon along by one place, riding on it
  bool Ride() {
    if (!mayMove || desk.Arranged || on == null || held) return false;
    desk.Read(true); var i = desk.Find(on);
    if (i == null || (moved.Count >= 2 && !moved.ContainsKey(i.Key))) return false;
    Box r = area; var free = new[] { -1, 1 }.Where(d => {
      var nx = i.X + d * desk.Cell.X; if (nx < r.L || nx + desk.Cell.X > r.R) return false;
      return !desk.Icons.Any(o => o.Key != i.Key && Math.Abs(o.X - nx) < desk.Cell.X * .9 && Math.Abs(o.Y - i.Y) < desk.Cell.Y * .9);
    }).ToList();
    if (free.Count == 0) return false;
    var dir = Any(free); var key = i.Key; var start = i.At;
    Add("look", 900); plan.Enqueue(new Step { Pose = "crouch", Ms = 900, Then = () => { right = dir > 0; } });
    const int parts = 8;
    for (var n = 1; n <= parts; n++) {
      var part = n;
      plan.Enqueue(new Step { Pose = "crouch2", Ms = 70, Then = () => {
        var c = desk.Find(key); if (c == null || Win.Pressed()) { plan.Clear(); Settle(key, start); return; }
        desk.Put(c, new Pt(start.X + dir * desk.Cell.X * part / parts, start.Y));
        desk.Read(true); c = desk.Find(key); if (c != null) { var s = TopOf(c); x = s.X; y = s.Y; on = key; }
        if (part == parts) Settle(key, start);
      } });
    }
    Add("happy", 1200); plan.Enqueue(new Step { Pose = "idle", Ms = 1500, Say = Any(new[] { "It was in the way.", "Better there.", "That was like that when I got here." }) });
    return true;
  }
  void Settle(string key, Pt was) {
    desk.Read(true); var c = desk.Find(key); if (c == null) return;
    int[] first; var o = moved.TryGetValue(key, out first) ? new Pt(first[0], first[1]) : was;
    if (c.At.X == o.X && c.At.Y == o.Y) moved.Remove(key); else moved[key] = new[] { o.X, o.Y, c.At.X, c.At.Y };
    Keep();
  }
  // Puts back only what is still where he left it. An icon that has been moved since is the person's own choice, and so is one put in its old place.
  void PutBack() {
    if (moved.Count == 0) return;
    desk.Read(true); if (desk.Icons.Count == 0) return;
    foreach (var m in moved.ToList()) {
      var i = desk.Find(m.Key); var v = m.Value;
      if (i != null && Math.Abs(i.At.X - v[2]) < 3 && Math.Abs(i.At.Y - v[3]) < 3 && !desk.Icons.Any(o => o.Key != m.Key && Math.Abs(o.At.X - v[0]) < desk.Cell.X / 2 && Math.Abs(o.At.Y - v[1]) < desk.Cell.Y / 2)) desk.Put(i, new Pt(v[0], v[1]));
      moved.Remove(m.Key);
    }
    desk.Read(true); Keep();
  }

  // ---- What to do next
  void Perform(Act a) {
    var b = now; if (a.Chase > 0 && on == null) for (var n = 0; n < a.Chase; n++) { Go(area.L + (.1 + dice.NextDouble() * .8) * (area.R - area.L), "run"); plan.Last().Prop = a.Prop; Add("crouch", 440); plan.Last().Prop = a.Prop; }
    foreach (var s in a.Steps) {
      var prop = a.Prop == "zzz" ? (s.Pose == "sleep" || s.Pose == "flop" ? "zzz" : null) : s.Pose == "wash" || s.Pose == "happy" ? null : a.Prop;
      plan.Enqueue(new Step { Pose = s.Pose, Ms = s.Ms * (s.Pose == "sleep" ? 1.5 + dice.NextDouble() * 4 : .8 + dice.NextDouble() * .5), Frame = s.Frame, Prop = prop });
    }
    if (a.After.Count > 0) { Add("happy", 1400); plan.Last().Say = Any(a.After); }
  }
  void Nap() { Add("knead", 2600); Add("loaf2", 1500); plan.Enqueue(new Step { Pose = dice.Next(3) == 0 ? "flop" : "sleep", Ms = 40000 + dice.Next(80000), Prop = "zzz" }); Add("yawn", 1400); Add("stretch", 3200); }
  string lastAct = "";
  void Act() {
    var some = look.Acts.Where(a => a.Id != lastAct && !(on != null && (a.Id == "yarn" || a.Id == "hunt" || a.Id == "roll"))).ToList(); if (some.Count == 0) return;
    var n = dice.NextDouble() * some.Sum(a => a.Weight); var act = some.FirstOrDefault(a => (n -= a.Weight) < 0) ?? some[0];
    lastAct = act.Id; Perform(act);
  }
  // The pointer moving about near his feet is too good to leave alone.
  bool Hunt() {
    Pt p; Win.GetCursorPos(out p); if (on != null || y < area.B - 5 || p.Y < area.B - 150 * S || p.Y > area.B || Math.Abs(p.X - x) > 260 * S || Math.Abs(p.X - x) < 20 * S || Win.Pressed()) return false;
    right = p.X > x; Add("crouch", 1500); Go(p.X + (p.X > x ? -26 : 26) * S, "run"); Add("bat", 1400); return true;
  }
  void Plan() {
    if (look.Calm) { Add("idle", 25000); Add("loaf", 40000); Add("sleep", 60000); return; }
    var d = dice.NextDouble();
    if (on != null) {
      if (d < .34) Nap(); else if (d < .44) HideAway(); else if (d < .54) { if (!Ride()) Act(); } else if (d < .74) { if (!ToIcon()) Down(); } else if (d < .84) Down(); else Act();
    } else if (y < area.B - 5) Fall();
    else if (d < .34) { if (!ToIcon()) Go(area.L + dice.NextDouble() * (area.R - area.L), "walk"); }
    else if (d < .41) Slip(); else if (d < .49) HideAway(); else if (d < .57) { if (!Hunt()) Act(); }
    else if (d < .63) { Go(area.L + dice.NextDouble() * (area.R - area.L), "run"); Add("crouch", 500); Go(area.L + dice.NextDouble() * (area.R - area.L), "run"); }
    else if (d < .82) Go(area.L + dice.NextDouble() * (area.R - area.L), "walk"); else Act();
    Add("idle", 900 + dice.Next(3000));
  }
  void Do(string act) { // only for the test
    plan.Clear(); now = null; line = -1;
    if (act == "icon") ToIcon(); else if (act == "nap") Nap(); else if (act == "slip") Slip(); else if (act == "hide") HideAway(); else if (act == "ride") Ride(); else if (act == "down") Down(); else if (act == "back") PutBack(); else if (act == "menu") OpenMenu(); else if (act == "wall") Wall(false, area.B - 120 * S); else Perform(look.Asks.Concat(look.Acts).First(a => a.Label == act || a.Id == act));
  }

  // ---- Drawing
  void SetPose(string p) {
    Move next; if (!look.Moves.TryGetValue(p, out next)) { p = "idle"; next = look.Moves[p]; }
    if (p == pose) { if (next.Hold) at = passes; return; }
    film.Clear(); List<int> way; if (move != null && look.Between.TryGetValue(move.Body + ">" + next.Body, out way)) foreach (var f in way) film.Add(new KeyValuePair<int, double>(f, look.Passing));
    passes = film.Count; film.AddRange(next.Show); pose = p; move = next; at = 0; shown = 0;
  }
  void Film(double ms) {
    shown += ms; while (shown >= film[at].Value) { if (at + 1 < film.Count) { shown -= film[at].Value; at++; } else if (move.Hold) { shown = 0; break; } else { shown -= film[at].Value; at = passes; } }
  }
  BitmapSource Cell(string key, BitmapSource sheet, int cx, int cy, int n) { BitmapSource c; key += cx + "," + cy; if (!cells.TryGetValue(key, out c)) { c = new CroppedBitmap(sheet, new Int32Rect(cx * n, cy * n, n, n)); c.Freeze(); cells[key] = c; } return c; }
  void Paint() {
    double u = S / dpi, w = 48 * u, feet = Height - 4 * u, px = Math.Round(x - WIDE * dpi / 2), py = Math.Round(y - feet * dpi);
    Win.SetWindowPos(me, IntPtr.Zero, (int)px, (int)py, 0, 0, 0x15);
    Canvas.SetLeft(body, WIDE / 2.0 - w / 2); Canvas.SetTop(body, Height - 48 * u); flip.ScaleX = right ? -1 : 1;
    var f = film[at].Key; if (f != column || look.Row != drawnRow) { column = f; drawnRow = look.Row; body.Source = Cell("c", look.Sheet, f, look.Row, 48); }
    room.Clip = line >= 0 ? new RectangleGeometry(new Rect(0, 0, WIDE, Math.Max(0, (line - py) / dpi))) : null;
    var side = right ? 1 : -1; var prop = held || now == null ? null : now.Prop; var n = prop == null ? -1 : look.PropNames.IndexOf(prop);
    toy.Visibility = n >= 0 ? Visibility.Visible : Visibility.Hidden;
    if (n >= 0) {
      if (toyName != prop || toyFrame != now.Frame) { toyName = prop; toyFrame = now.Frame; toy.Source = Cell("p", look.Props, Math.Min(2, now.Frame), n, 16); }
      var roll = prop == "yarn" || prop == "mouse" ? Math.Sin(clock / 320) * 5 - 5 : 0; var lift = prop == "feather" ? 20 + Math.Sin(clock / 200) * 4 : 3; var swing = prop == "feather" ? Math.Sin(clock / 260) * 6 : 0;
      Canvas.SetLeft(toy, WIDE / 2.0 + side * (19 - roll + swing) * u - 8 * u); Canvas.SetTop(toy, Height - (lift + 16) * u);
    }
    var dot = prop == "laser" || prop == "moth"; light.Visibility = dot ? Visibility.Visible : Visibility.Hidden;
    if (dot) {
      light.Width = light.Height = (prop == "moth" ? 3.5 : 3) * u; light.Fill = new SolidColorBrush(prop == "moth" ? Color.FromRgb(255, 208, 138) : Color.FromRgb(255, 70, 80));
      Canvas.SetLeft(light, WIDE / 2.0 + side * 27 * u + Math.Sin(clock / 310) * 5 * u); Canvas.SetTop(light, Height - (prop == "moth" ? 30 : 7) * u + Math.Cos(clock / 430) * (prop == "moth" ? 5 : .5) * u);
    }
    zzz.Visibility = prop == "zzz" ? Visibility.Visible : Visibility.Hidden;
    if (prop == "zzz") { var k = clock / 2600 % 1; zzz.Text = "z"; zzz.FontSize = 11 + k * 5; zzz.Opacity = Math.Sin(k * Math.PI); Canvas.SetLeft(zzz, WIDE / 2.0 + side * (8 - Math.Sin(k * 6) * 2) * u); Canvas.SetTop(zzz, Height - (24 + k * 14) * u); }
    var talks = DateTime.UtcNow < hush && words.Text.Length > 0; bubble.Visibility = talks ? Visibility.Visible : Visibility.Hidden;
    if (talks) { bubble.Measure(new Size(WIDE, 400)); var b = bubble.DesiredSize; var left = (WIDE - b.Width) / 2; left = Math.Max((area.L - px) / dpi + 4, Math.Min((area.R - px) / dpi - b.Width - 4, left)); Canvas.SetLeft(bubble, Math.Max(0, Math.Min(WIDE - b.Width, left))); Canvas.SetTop(bubble, Math.Max(0, Height - (pose == "sleep" || pose == "loaf" ? 30 : 46) * u - b.Height)); }
  }

  // ---- His menu
  MenuItem Item(string text, Action run) { var m = new MenuItem { Header = text }; if (run != null) m.Click += (s, e) => run(); return m; }
  void OpenMenu() {
    Stop("look", 20000);
    var menu = new ContextMenu(); var hours = (DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalHours - fed / 3600000;
    menu.Items.Add(new MenuItem { Header = look.Name + ", " + (hours < 3 ? "full" : hours < 9 ? "peckish" : "hungry"), IsEnabled = false });
    foreach (var g in look.Asks.GroupBy(a => a.Group)) {
      var into = g.Key == "" ? null : Item(g.Key, null); if (into != null) menu.Items.Add(into);
      foreach (var a in g) { var ask = a; var i = Item(a.Label, () => { Stop("look", 300); if (on != null || y < area.B - 5) Down(); if (ask.Group == "Feed") { fed = (DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalMilliseconds; Keep(); } Perform(ask); }); if (into != null) into.Items.Add(i); else menu.Items.Add(i); }
    }
    menu.Items.Add(Item("Take a nap", () => { Stop("yawn", 1400); if (on == null) ToIcon(); Nap(); }));
    menu.Items.Add(new Separator());
    var sizes = Item("Size", null); var names = new[] { "Small", "Medium", "Large", "Very large" };
    for (var n = 0; n < 4; n++) { var z = n - 1; sizes.Items.Add(new MenuItem { Header = names[n], IsChecked = size == z }); ((MenuItem)sizes.Items[n]).Click += (s, e) => { size = z; Resize(); Keep(); Stop("happy", 1000); }; }
    menu.Items.Add(sizes);
    var t = Item("Walk over my windows", () => { top = !top; Keep(); Level(); }); t.IsChecked = top; menu.Items.Add(t);
    var m = Item("May move icons", () => { mayMove = !mayMove; if (!mayMove) PutBack(); Keep(); }); m.IsChecked = mayMove; menu.Items.Add(m);
    var back = Item("Put the icons back", () => { Stop("down", 800); PutBack(); Fall(); }); back.IsEnabled = moved.Count > 0; menu.Items.Add(back);
    menu.Items.Add(new Separator());
    menu.Items.Add(Item("Go back to the dashboard", () => GoIn(null)));
    menu.Items.Add(Item("Close until Windows starts again", () => { Leave(); Program.Code = 0; Application.Current.Shutdown(); }));
    menu.Items.Add(Item("Remove from this computer", () => {
      if (MessageBox.Show("Remove the desktop cat from this computer? The icons go back to where they were, and he stays in your dashboard.", "Desktop cat", MessageBoxButton.OKCancel) != MessageBoxResult.OK) return;
      Leave(); Program.Code = 3; Application.Current.Shutdown();
    }));
    menu.Closed += (s, e) => { if (now != null && now.Ms == 20000) { plan.Clear(); now = null; Add("idle", 600); if (on == null && y < area.B - 5) Fall(); } };
    menu.PlacementTarget = body; menu.Placement = System.Windows.Controls.Primitives.PlacementMode.MousePoint;
    Activate(); menu.IsOpen = true;
  }
}

// ---------------------------------------------------------------- Listening to the dashboard, on this computer only
class Ear {
  readonly Cat cat; readonly string site; readonly TcpListener door;
  public Ear(Cat cat, string site, int port) { this.cat = cat; this.site = site; door = new TcpListener(IPAddress.Loopback, port); door.Server.ExclusiveAddressUse = true; door.Start(); new Thread(Listen) { IsBackground = true }.Start(); }
  void Listen() { while (true) { try { var c = door.AcceptTcpClient(); ThreadPool.QueueUserWorkItem(o => { using (c) { try { Serve(c); } catch { } } }); } catch { Thread.Sleep(500); } } }
  void Serve(TcpClient c) {
    c.ReceiveTimeout = c.SendTimeout = 5000; c.NoDelay = true; var s = c.GetStream();
    var head = new StringBuilder(); int b;
    while (!(head.Length > 3 && head[head.Length - 1] == '\n' && head[head.Length - 3] == '\n')) { if ((b = s.ReadByte()) < 0 || head.Length > 16000) return; head.Append((char)b); }
    var lines = head.ToString().Split(new[] { "\r\n" }, StringSplitOptions.None); var first = lines[0].Split(' ');
    Func<string, string> get = n => { var l = lines.Skip(1).FirstOrDefault(v => v.StartsWith(n + ":", StringComparison.OrdinalIgnoreCase)); return l == null ? "" : l.Substring(n.Length + 1).Trim(); };
    // Read to the end whoever is asking: closing on something unread would look like a broken line.
    int length; if (!int.TryParse(get("Content-Length"), out length)) length = 0;
    if (length < 0 || length > 4000000) return;
    var body = new byte[length]; for (var n = 0; n < length;) { var got = s.Read(body, n, length - n); if (got <= 0) return; n += got; }
    // Only the dashboard's own address, asking for this computer by number: no other site, and no name that was pointed here.
    if (get("Origin") != site || !get("Host").StartsWith("127.0.0.1:", StringComparison.Ordinal)) { Reply(s, "403 Forbidden", "{}", false); return; }
    if (first[0] == "OPTIONS") { Reply(s, "204 No Content", "", true); return; }
    if (first[0] != "POST") { Reply(s, "400 Bad Request", "{}", true); return; }
    string answer, state = "200 OK";
    try { answer = (string)cat.Dispatcher.Invoke(new Func<string>(() => cat.Answer(first[1].Trim('/'), Encoding.UTF8.GetString(body)))); }
    catch (Exception e) { state = "500 Error"; answer = new JavaScriptSerializer().Serialize(new Dict { { "error", (e.InnerException ?? e).Message } }); }
    Reply(s, state, answer, true);
  }
  void Reply(Stream s, string state, string body, bool ours) {
    var b = Encoding.UTF8.GetBytes(body);
    var h = "HTTP/1.1 " + state + "\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: " + b.Length + "\r\nConnection: close\r\nCache-Control: no-store\r\n" + (ours ? "Access-Control-Allow-Origin: " + site + "\r\nAccess-Control-Allow-Methods: POST\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\nVary: Origin\r\n" : "") + "\r\n";
    var t = Encoding.ASCII.GetBytes(h); s.Write(t, 0, t.Length); s.Write(b, 0, b.Length); s.Flush();
  }
}

public static class Program {
  public static int Code;
  // 0: closed. 2: asked to stop. 3: remove it.
  public static int Run(string folder, string site, int port, bool trial) {
    var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown }; var cat = new Cat(folder, site, trial); var ear = new Ear(cat, site, port); cat.Wake();
    app.SessionEnding += (s, e) => cat.Leave();
    var stop = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) }; stop.Tick += (s, e) => { if (File.Exists(Path.Combine(folder, "stop"))) { cat.Leave(); Code = 2; app.Shutdown(); } }; stop.Start();
    app.Run(); GC.KeepAlive(ear); return Code;
  }
}
}
'@

function Open-Code {
  Add-Type -IgnoreWarnings -TypeDefinition $Code -ReferencedAssemblies PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Core, System.Web.Extensions, System.Windows.Forms, System.Drawing
}
function Uninstall {
  foreach ($path in $Shortcut, $StopFile, $Installed, (Join-Path $Folder 'state.json'), (Join-Path $Folder 'look.json'), (Join-Path $Folder 'problems.txt')) { if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force } }
  if ((Test-Path -LiteralPath $Folder) -and -not (Get-ChildItem -LiteralPath $Folder -Force)) { Remove-Item -LiteralPath $Folder -Force }
}
# Only one copy runs at a time. A new one asks the old one to stop, and waits for it.
$Only = New-Object Threading.Mutex $false, 'LifeDashboardCat'
function Enter-Only([int]$wait) { try { $Only.WaitOne($wait) } catch [Threading.AbandonedMutexException] { $true } }
function Stop-Background {
  Set-Content -LiteralPath $StopFile '' -Encoding Ascii
  $free = Enter-Only 15000
  if ($free) { $Only.ReleaseMutex() }
  if (Test-Path -LiteralPath $StopFile) { Remove-Item -LiteralPath $StopFile -Force }
  $free
}
function Start-Cat {
  if (-not (Enter-Only 0)) { return }
  if (Test-Path -LiteralPath $StopFile) { Remove-Item -LiteralPath $StopFile -Force }
  try {
    Open-Code
    $end = [LifeCat.Program]::Run($Folder, $Site, 47315, [bool]$Trial)
  } catch {
    "$(Get-Date -Format s) $($_ | Out-String)" | Add-Content -LiteralPath (Join-Path $Folder 'problems.txt')
    return
  } finally { $Only.ReleaseMutex() }
  if ($end -eq 3) { Uninstall }
}
function Set-Up {
  Write-Host ''
  Write-Host '  Life dashboard: the cat on your desktop' -ForegroundColor Yellow
  Write-Host ''
  if (Test-Path -LiteralPath $Installed) {
    $answer = Read-Host '  He is already set up here. Press Enter to set him up again, or type R to remove him'
    if (-not (Stop-Background)) { Write-Host '  The old copy is still busy. Restart the computer and try again.'; return }
    if ($answer -match '^\s*r') { Uninstall; Write-Host '  Removed. Nothing is left on this computer.'; return }
  }
  try { Open-Code } catch {
    Write-Host '  Windows did not let the cat be built on this computer. Nothing was changed. This is what it said:' -ForegroundColor Red
    Write-Host "  $($_.Exception.Message)"
    return
  }
  $done = $false
  try {
    $null = New-Item $Folder -ItemType Directory -Force
    Copy-Item -LiteralPath $PSCommandPath $Installed -Force
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut)
    $link.TargetPath = Join-Path $PSHOME 'powershell.exe'; $link.Arguments = $RunArguments; $link.WindowStyle = 7; $link.Description = 'The life dashboard cat, on your desktop'
    $link.Save()
    Start-Process (Join-Path $PSHOME 'powershell.exe') -ArgumentList $RunArguments -WindowStyle Hidden
    Write-Host '  Waking him up...'
    for ($i = 0; $i -lt 40 -and -not $done; $i++) {
      Start-Sleep -Milliseconds 500
      try { $null = Invoke-RestMethod 'http://127.0.0.1:47315/hello' -Method Post -Body '{}' -Headers @{ Origin = $Site } -UseBasicParsing -TimeoutSec 2; $done = $true } catch { }
    }
    if ($done) { Write-Host '  Ready. Go back to your dashboard and press Connect, then drag him out of the window.' -ForegroundColor Green }
    else {
      Write-Host '  He did not wake up, so he was taken off again.' -ForegroundColor Red
      $notes = Join-Path $Folder 'problems.txt'
      if (Test-Path -LiteralPath $notes) { Get-Content -LiteralPath $notes | Select-Object -First 12 | ForEach-Object { Write-Host "  $_" } }
    }
  } catch { Write-Host "  It did not work: $($_.Exception.Message)" -ForegroundColor Red }
  finally { if (-not $done) { $null = Stop-Background; Uninstall } }
}
if ($Background) { Start-Cat } else { Set-Up; Write-Host ''; $null = Read-Host '  Press Enter to close' }
