import { TestBed } from '@angular/core/testing';
import { ProfileCardComponent } from './profile-card.component';

describe('ProfileCardComponent', () => {
  it('renders profile info and emits swipe actions', async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileCardComponent]
    }).compileComponents();

    const fixture = TestBed.createComponent(ProfileCardComponent);
    fixture.componentRef.setInput('card', {
      encryptedUserId: 'tok-maya',
      username: 'maya_sharma',
      fullName: 'Maya Sharma',
      age: 25,
      gender: 'Female',
      city: 'Mumbai',
      occupation: 'UX Researcher',
      lookingFor: 'Long-term relationship',
      bio: 'Coffee and sunsets',
      distanceKm: 2.3,
      isVerified: true,
      isOnline: true,
      lastActiveUtc: new Date().toISOString(),
      avatarUrl: 'https://example.com/a.jpg',
      photos: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
      interests: ['Coffee', 'Art'],
      compatibilityScore: 92
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Maya Sharma, 25');
    expect(el.textContent).toContain('92% Match');
    expect(el.textContent).toContain('Coffee');

    const emitted: string[] = [];
    fixture.componentInstance.swipe.subscribe((a) => emitted.push(a));

    const buttons = Array.from(el.querySelectorAll('button'));
    const likeBtn = buttons.find((b) => b.textContent?.includes('Like'));
    const passBtn = buttons.find((b) => b.textContent?.includes('Pass'));
    likeBtn?.click();
    passBtn?.click();

    expect(emitted).toEqual(['Like', 'Pass']);
  });
});
