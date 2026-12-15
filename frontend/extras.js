let shipping={free_from:999,fee:79};
const shipFor=t=>t>=shipping.free_from?0:shipping.fee;
api('/settings').then(s=>shipping=s).catch(()=>{});
pages.forgot=async()=>'<h2>Reset password</h2><form class="stack" data-send="/auth/forgot" data-method="POST"><input name="email" type="email" placeholder="Email" required><button>Request reset link</button></form><p>Email delivery is not set up yet. When run locally, the link appears in the server window.</p>';
pages.reset=async t=>`<h2>Choose a new password</h2><form class="stack" data-send="/auth/reset" data-method="POST"><input type="hidden" name="token" value="${esc(t)}"><input name="password" type="password" placeholder="New password (8+ characters)" required><button>Save password</button></form>`;
pages.adminsettings=async()=>{shipping=await api('/settings');return tabs+`<h2>Store settings</h2><form class="stack" data-send="/admin/settings" data-method="PUT"><label>Free delivery from (₹)<input name="free_from" type="number" min="0" value="${shipping.free_from}" required></label><label>Delivery fee (₹)<input name="fee" type="number" min="0" value="${shipping.fee}" required></label><button>Save settings</button></form>`};
view.addEventListener('click',e=>{if(e.target.classList.contains('thumb'))$('.product-gallery .pic').src=e.target.src});
