// AI provider sites the panel does not read. Each entry also covers its subdomains.
const BLOCKED_DOMAINS = [
  // Anthropic
  'claude.ai', 'claude.com', 'anthropic.com',
  // OpenAI
  'chatgpt.com', 'chat.com', 'openai.com', 'sora.com',
  // Google
  'gemini.google.com', 'bard.google.com', 'aistudio.google.com', 'notebooklm.google.com', 'notebooklm.google',
  'labs.google', 'deepmind.google', 'deepmind.com', 'ai.google.dev',
  // Microsoft
  'copilot.microsoft.com', 'copilot.cloud.microsoft',
  // Meta
  'meta.ai', 'ai.meta.com', 'llama.com',
  // Mistral
  'mistral.ai',
  // NVIDIA
  'build.nvidia.com',
  // xAI
  'x.ai', 'grok.com',
  // DeepSeek
  'deepseek.com',
  // Moonshot (Kimi)
  'kimi.com', 'kimi.ai', 'moonshot.cn', 'moonshot.ai',
  // Alibaba (Qwen / Tongyi)
  'qwen.ai', 'qwenlm.ai', 'tongyi.com', 'tongyi.aliyun.com', 'qianwen.com', 'qianwen.aliyun.com', 'dashscope.aliyun.com', 'bailian.console.aliyun.com',
  // Zhipu (GLM)
  'chatglm.cn', 'zhipuai.cn', 'bigmodel.cn', 'z.ai',
  // Baidu (ERNIE)
  'yiyan.baidu.com', 'ernie.baidu.com', 'qianfan.baidubce.com',
  // ByteDance (Doubao)
  'doubao.com', 'coze.com', 'coze.cn',
  // Tencent (Yuanbao / Hunyuan)
  'yuanbao.tencent.com', 'hunyuan.tencent.com',
  // MiniMax
  'minimax.io', 'minimaxi.com', 'hailuoai.com', 'hailuo.ai',
  // StepFun, 01.AI, iFlytek, Baichuan, SenseTime, Manus
  'stepfun.com', 'yuewen.cn', '01.ai', 'lingyiwanwu.com', 'xinghuo.xfyun.cn', 'baichuan-ai.com', 'sensetime.com', 'manus.im',
  // Other AI providers and chat services
  'perplexity.ai', 'cohere.com', 'cohere.ai', 'huggingface.co', 'character.ai', 'poe.com', 'you.com', 'pi.ai', 'inflection.ai',
  'ai21.com', 'together.ai', 'groq.com', 'replicate.com', 'stability.ai', 'midjourney.com', 'runwayml.com', 'elevenlabs.io',
  'phind.com', 'lmarena.ai', 'openrouter.ai', 'reka.ai', 'aleph-alpha.com', 't3.chat',
];

export function isBlockedSite(url?: string) {
  let host: string;
  try { host = new URL(url ?? '').hostname.replace(/\.$/, ''); } catch { return false; }
  return BLOCKED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}
