import { describe, expect, it, vi } from 'vitest';
import { sharePicture } from './sharePicture';

function fakeSdk() {
  return { commands: { openShareMomentDialog: vi.fn(async (_: { mediaUrl: string }) => null) } };
}

describe('sharePicture', () => {
  it("uploads with the player's token, then opens Discord's share dialog on the uploaded picture", async () => {
    const sdk = fakeSdk();
    const upload = vi.fn(async (_token: string) => ({ mediaUrl: 'https://cdn.discordapp.com/attachments/1/2/rok.png' }));
    await sharePicture(sdk, 'token-1', upload);
    expect(upload).toHaveBeenCalledWith('token-1');
    expect(sdk.commands.openShareMomentDialog).toHaveBeenCalledWith({ mediaUrl: 'https://cdn.discordapp.com/attachments/1/2/rok.png' });
  });

  it('opens nothing without a sign-in token or when the upload fails', async () => {
    const sdk = fakeSdk();
    const upload = vi.fn(async () => ({ mediaUrl: 'x' }));
    await expect(sharePicture(sdk, null, upload)).rejects.toThrow('Reopen Rok');
    expect(upload).not.toHaveBeenCalled();
    await expect(sharePicture(sdk, 't', () => Promise.reject(new Error('Discord is down')))).rejects.toThrow('Discord is down');
    expect(sdk.commands.openShareMomentDialog).not.toHaveBeenCalled();
  });
});
