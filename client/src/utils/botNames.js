// Common Indian first names across regions and genders, for the computer player in a quick match
// when nobody else is online. Short forms people actually use as display names.
export const BOT_NAMES = [
  // Hindi belt
  'Aarav', 'Vivaan', 'Aditya', 'Rohan', 'Ankit', 'Rahul', 'Amit', 'Saurabh', 'Vikas', 'Nikhil',
  'Pooja', 'Neha', 'Priya', 'Anjali', 'Shreya', 'Kavya', 'Riya', 'Sakshi', 'Divya', 'Nisha',
  'Ayush', 'Harsh', 'Manish', 'Deepak', 'Sonal', 'Ritu', 'Swati', 'Garima',
  // Bengali
  'Arijit', 'Sourav', 'Debashish', 'Abhijit', 'Subho', 'Anirban', 'Riddhi', 'Moumita', 'Ananya',
  'Payel', 'Tanushree', 'Sayantika', 'Rupa', 'Arnab',
  // Tamil
  'Karthik', 'Arun', 'Senthil', 'Vignesh', 'Prakash', 'Dinesh', 'Lakshmi', 'Meena', 'Divyaa',
  'Kavitha', 'Revathi', 'Gayathri', 'Sathya', 'Bharathi', 'Muthu',
  // Telugu
  'Srinivas', 'Venkat', 'Ravi', 'Sai', 'Teja', 'Charan', 'Harika', 'Sravani', 'Swathi', 'Keerthi',
  'Bhavana', 'Mounika', 'Naveen', 'Chaitanya',
  // Marathi
  'Omkar', 'Sagar', 'Tushar', 'Prathamesh', 'Siddhesh', 'Aniket', 'Rutuja', 'Sayali', 'Prajakta',
  'Ketaki', 'Madhura', 'Shruti', 'Pranav',
  // Gujarati
  'Hardik', 'Jignesh', 'Parth', 'Chirag', 'Dhruv', 'Bhavesh', 'Hetal', 'Krupa', 'Foram', 'Dhara',
  'Komal', 'Jinal', 'Nirav',
  // Punjabi
  'Gurpreet', 'Harpreet', 'Manpreet', 'Jaspreet', 'Simran', 'Navneet', 'Arjun', 'Karan', 'Jasleen',
  'Harleen', 'Amrit', 'Sukhman', 'Rajveer', 'Kirat',
  // Malayalam
  'Abhilash', 'Anoop', 'Vishnu', 'Akhil', 'Sreejith', 'Nithin', 'Anju', 'Aswathy', 'Athira', 'Reshma',
  'Lekha', 'Nimisha', 'Gokul',
  // Kannada
  'Manjunath', 'Prajwal', 'Darshan', 'Shreyas', 'Kiran', 'Chetan', 'Pavithra', 'Spoorthi', 'Sahana',
  'Rashmi', 'Deepika', 'Ramya', 'Yashas',
  // Odia
  'Subhashree', 'Smruti', 'Debasis', 'Satyajit', 'Bishnu', 'Sasmita', 'Lopamudra', 'Pradeep',
  'Soumya', 'Itishree', 'Rakesh', 'Jyoti', 'Sneha', 'Tanmay'
];

const UNIQUE = Array.from(new Set(BOT_NAMES));

// A name that is not the player's own (case-insensitive).
export function pickBotName(avoid = '', rng = Math.random) {
  const skip = String(avoid || '').trim().toLowerCase();
  const pool = UNIQUE.filter(n => n.toLowerCase() !== skip);
  return pool[Math.floor(rng() * pool.length)] || 'Asha';
}
