class ApiEndpoints {
  ApiEndpoints._();

  static const String health = '/api/health';
  static const String status = '/api/status';
  static const String qr = '/api/qr';
  static const String pairCode = '/api/pair-code';
  static const String restart = '/api/restart';
  static const String logout = '/api/logout';
  static const String stop = '/api/stop';
  static const String commands = '/api/commands';
  static const String chats = '/api/chats';
  static const String commandsRun = '/api/commands/run';
  static const String commandsCancel = '/api/commands/cancel';
  static const String results = '/api/results';
  static const String access = '/api/access';
  static String accessUser(String chat, String jid) =>
      '/api/access/${Uri.encodeComponent(chat)}/${Uri.encodeComponent(jid)}';
  static String accessChat(String chat) =>
      '/api/access/${Uri.encodeComponent(chat)}';
  static const String settings = '/api/settings';
  static const String logs = '/api/logs';
  static const String fish = '/api/fish';
  static const String fishKeys = '/api/fish/keys';
  static const String fishModel = '/api/fish/model';
  static const String fishVoice = '/api/fish/voice';
  static const String fishVoices = '/api/fish/voices';
  static const String rvc = '/api/rvc';
  static String rvcModel(String nombre) =>
      '/api/rvc/${Uri.encodeComponent(nombre)}';
  static const String media = '/api/media';
  static const String ollamaStart = '/api/ollama/start';
  static const String ollamaStop = '/api/ollama/stop';
  static const String ws = '/ws';
}
