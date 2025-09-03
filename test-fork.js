const http = require('http');

const data = JSON.stringify({
  prompt: 'Testing fork functionality - this should create a new session'
});

const options = {
  hostname: 'localhost',
  port: 3001,
  path: '/api/sessions/test-session/fork',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  }
};

const req = http.request(options, (res) => {
  console.log(`Status: ${res.statusCode}`);
  
  res.setEncoding('utf8');
  let responseData = '';
  
  res.on('data', (chunk) => {
    responseData += chunk;
  });
  
  res.on('end', () => {
    console.log('Response:', responseData);
  });
});

req.on('error', (error) => {
  console.error('Error:', error.message);
  console.log('Make sure the server is running with: bun run server:dev');
});

req.write(data);
req.end();